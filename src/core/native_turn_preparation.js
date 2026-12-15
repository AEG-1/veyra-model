
'use strict';

const effects = __require("src/core/effects.js");
const advancedResource = __require("src/core/advanced_resource.js");
const { jsRound } = __require("src/core/combat_math.js");

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function byId(roster, id) {
  const matches = roster.filter(unit => unit && String(unit.id) === String(id));
  if (matches.length !== 1) {
    fail('NATIVE_TURN_ACTOR_ID_INVALID', `expected exactly one combatant for actor ${id}; found ${matches.length}`);
  }
  return matches[0];
}

function validateCounter(unit, key) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(unit, key);
  } catch (_reflectionError) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      'Native turn status counter must be an own nonnegative integer data property',
      { field: key, reason: 'reflection_failure' });
  }
  if (!descriptor) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      'Native turn status counter must be an own nonnegative integer data property',
      { field: key, reason: 'missing_own_data' });
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      'Native turn status counter must be an own nonnegative integer data property',
      { field: key, reason: 'accessor' });
  }
  const value = descriptor.value;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      'Native turn status counter must be an own nonnegative integer data property',
      { field: key, reason: 'invalid_value' });
  }
  return { value, writable: descriptor.writable === true };
}

function validateOwnerEndState(actor) {
  for (const key of [
    'miracleThreadHealCut', 'oathShieldCooldown', 'manaShieldTurns',
    'reviveShieldTurns', 'partyArmorPenTurns'
  ]) validateCounter(actor, key);

  for (const key of ['shield', 'reviveShieldAmount']) {
    const value = actor[key];
    if (!Object.prototype.hasOwnProperty.call(actor, key)
        || typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.${key} must be an explicit nonnegative number`, {
        actorId: String(actor.id), field: key, value
      });
    }
  }
  if (!Object.prototype.hasOwnProperty.call(actor, 'oathShieldLayer')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.oathShieldLayer must be explicitly null or a complete layer ledger`, {
      actorId: String(actor.id), field: 'oathShieldLayer'
    });
  }
  if (!Object.prototype.hasOwnProperty.call(actor, 'manaShieldLayer')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.manaShieldLayer must be explicitly null or a complete layer ledger`, {
      actorId: String(actor.id), field: 'manaShieldLayer'
    });
  }
  if (!Object.prototype.hasOwnProperty.call(actor, 'divineBarrierLayer')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.divineBarrierLayer must be explicitly null or a complete layer ledger`, {
      actorId: String(actor.id), field: 'divineBarrierLayer'
    });
  }
  if (!Object.prototype.hasOwnProperty.call(actor, 'runicMomentumLayer')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.runicMomentumLayer must be explicitly null or a complete layer ledger`, {
      actorId: String(actor.id), field: 'runicMomentumLayer'
    });
  }
  if (!Object.prototype.hasOwnProperty.call(actor, 'runeboundSlashLayer')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.runeboundSlashLayer must be explicitly null or a complete layer ledger`, {
      actorId: String(actor.id), field: 'runeboundSlashLayer'
    });
  }
  if (!Object.prototype.hasOwnProperty.call(actor, 'coGrantShieldBundle')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.coGrantShieldBundle must be explicitly null or a complete composite layer ledger`, {
      actorId: String(actor.id), field: 'coGrantShieldBundle'
    });
  }
  for (const field of ['radiantGuardShieldLayer', 'sacredOathShieldLayer', 'radiantGuardSacredOathBundle']) {
    if (!Object.prototype.hasOwnProperty.call(actor, field)) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.${field} must be explicitly null or a complete support shield ledger`, {
        actorId: String(actor.id), field
      });
    }
  }
  try {
    effects.validateManaShieldLayerState(actor, { allowAbsent: false });
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.manaShieldLayer is invalid or inconsistent with aggregate shield`, {
      actorId: String(actor.id), field: 'manaShieldLayer', causeCode: error.code || null,
      value: actor.manaShieldLayer, manaShieldTurns: actor.manaShieldTurns, shield: actor.shield
    });
  }
  try {
    effects.validateDivineBarrierLayerState(actor, { allowAbsent: false });
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.divineBarrierLayer is invalid or inconsistent with aggregate shield`, {
      actorId: String(actor.id), field: 'divineBarrierLayer', causeCode: error.code || null,
      value: actor.divineBarrierLayer, shield: actor.shield
    });
  }
  try {
    effects.validateRunicMomentumLayerState(actor, { allowAbsent: false });
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.runicMomentumLayer is invalid or inconsistent with aggregate shield`, {
      actorId: String(actor.id), field: 'runicMomentumLayer', causeCode: error.code || null,
      value: actor.runicMomentumLayer, shield: actor.shield
    });
  }
  try {
    effects.validateRuneboundSlashLayerState(actor, { allowAbsent: false });
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.runeboundSlashLayer is invalid or inconsistent with aggregate shield`, {
      actorId: String(actor.id), field: 'runeboundSlashLayer', causeCode: error.code || null,
      value: actor.runeboundSlashLayer, shield: actor.shield
    });
  }
  if (actor.oathShieldLayer !== null) {
    const layer = actor.oathShieldLayer;
    if (!layer || typeof layer !== 'object' || Array.isArray(layer)
        || typeof layer.remaining !== 'number' || !Number.isFinite(layer.remaining) || layer.remaining < 0
        || typeof layer.capacity !== 'number' || !Number.isFinite(layer.capacity) || layer.capacity <= 0
        || layer.remaining > layer.capacity
        || !Number.isInteger(layer.turnsRemaining) || layer.turnsRemaining < 1 || layer.turnsRemaining > 2
        || actor.shield + 1e-9 < layer.remaining) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.oathShieldLayer is invalid or inconsistent with aggregate shield`, {
        actorId: String(actor.id), field: 'oathShieldLayer', value: layer, shield: actor.shield
      });
    }
    if (layer.remaining > 0 && actor.reviveShieldAmount > 0) {
      fail('NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED', `${actor.id} has overlapping Oathshield and Revive layers`, {
        actorId: String(actor.id), pendingLayers: ['oathshield', 'revive']
      });
    }
  }
  try {
    effects.validateRadiantGuardShieldLayerState(actor, { allowAbsent: false });
    effects.validateSacredOathShieldLayerState(actor, { allowAbsent: false });
    effects.validateRadiantGuardSacredOathBundleState(actor, { allowAbsent: false });
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id} support shield ledger is invalid or inconsistent with aggregate shield`, {
      actorId: String(actor.id), field: error.field || 'supportShieldLayer', causeCode: error.code || null,
      shield: actor.shield
    });
  }
  try {
    effects.inspectShieldLedger(actor);
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id} has invalid canonical shield ledger state`, {
      actorId: String(actor.id), field: error.field || 'shieldLedger',
      causeCode: error.code || null, shield: actor.shield,
      reviveShieldAmount: actor.reviveShieldAmount
    });
  }
  if (typeof actor.partyArmorPenSkipNextOwnerEnd !== 'boolean') {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.partyArmorPenSkipNextOwnerEnd must be explicitly boolean`, {
      actorId: String(actor.id), field: 'partyArmorPenSkipNextOwnerEnd'
    });
  }
  if (typeof actor.burnActionPending !== 'boolean') {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.burnActionPending must be explicitly boolean`, {
      actorId: String(actor.id), field: 'burnActionPending'
    });
  }
  if (typeof actor.burnDamagePenaltyActive !== 'boolean') {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.burnDamagePenaltyActive must be explicitly boolean`, {
      actorId: String(actor.id), field: 'burnDamagePenaltyActive'
    });
  }
  try {
    effects.validateAegisProtectionState(actor);
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.aegisProtections is invalid`, {
      actorId: String(actor.id), field: 'aegisProtections', causeCode: error.code || null
    });
  }
  if (!Array.isArray(actor.effects)) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.effects must be an explicit array for owner-turn finalization`, {
      actorId: String(actor.id), field: 'effects'
    });
  }
  for (const [index, timed] of actor.effects.entries()) {
    if (!timed || !Number.isInteger(timed.turns) || timed.turns < 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.effects[${index}].turns must be a nonnegative integer`, {
        actorId: String(actor.id), field: `effects[${index}].turns`
      });
    }
  }
  if (actor.partyArmorPenTurns > 0) {
    for (const key of ['armorPenBuff', 'partyArmorPenBuff']) {
      if (typeof actor[key] !== 'number' || !Number.isFinite(actor[key]) || actor[key] < 0) {
        fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.${key} must be explicit while party AP is active`, {
          actorId: String(actor.id), field: key, value: actor[key]
        });
      }
    }
  }
}


function validateTargetShieldDamageState(actor, target, phase) {
  for (const field of ['oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer', 'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle', 'radiantGuardShieldLayer', 'sacredOathShieldLayer', 'radiantGuardSacredOathBundle']) {
    if (!Object.prototype.hasOwnProperty.call(target, field)) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${target.id}.${field} must be explicit before ${phase}`, {
        actorId: String(actor.id), targetId: String(target.id), field
      });
    }
  }
  try {
    effects.validateOathShieldLayerState(target, { allowAbsent: false });
    effects.validateManaShieldLayerState(target, { allowAbsent: false });
    effects.validateDivineBarrierLayerState(target, { allowAbsent: false });
    effects.validateRunicMomentumLayerState(target, { allowAbsent: false });
    effects.validateRuneboundSlashLayerState(target, { allowAbsent: false });
    effects.validateRadiantGuardShieldLayerState(target, { allowAbsent: false });
    effects.validateSacredOathShieldLayerState(target, { allowAbsent: false });
    effects.validateRadiantGuardSacredOathBundleState(target, { allowAbsent: false });
    effects.assertShieldDamageResolvable(target);
  } catch (error) {
    fail('NATIVE_TURN_SHIELD_LAYER_UNRESOLVED', `${target.id} shield state cannot be resolved before ${phase}`, {
      actorId: String(actor.id), targetId: String(target.id), phase,
      causeCode: error.code || null, layers: error.layers || null
    });
  }
}

function validateOwnerStartLedgers(actor) {
  const pending = [];

  if (!Array.isArray(actor.meteorQueue)) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.meteorQueue must be an explicit array`, {
      actorId: String(actor.id), field: 'meteorQueue'
    });
  }
  for (const [index, meteor] of actor.meteorQueue.entries()) {
    if (!meteor || typeof meteor !== 'object'
        || typeof meteor.targetId !== 'string' || !meteor.targetId.trim()
        || meteor.due !== 'next_owner_turn_start'
        || typeof meteor.multiplier !== 'number' || !Number.isFinite(meteor.multiplier)
        || meteor.multiplier <= 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.meteorQueue[${index}] is invalid`, {
        actorId: String(actor.id), field: `meteorQueue[${index}]`, value: meteor
      });
    }
  }

  if (!Number.isInteger(actor.chaosMarks) || actor.chaosMarks < 0) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.chaosMarks must be an explicit nonnegative integer`, {
      actorId: String(actor.id), field: 'chaosMarks', value: actor.chaosMarks
    });
  }
  const hasChaosEruption = actor.chaosMarks >= 9;

  if (!Number.isInteger(actor.chaosRecoveryTurns) || actor.chaosRecoveryTurns < 0) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.chaosRecoveryTurns must be an explicit nonnegative integer`, {
      actorId: String(actor.id), field: 'chaosRecoveryTurns', value: actor.chaosRecoveryTurns
    });
  }
  if (!Array.isArray(actor.chaosRecoveryChains)) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.chaosRecoveryChains must be an explicit array`, {
      actorId: String(actor.id), field: 'chaosRecoveryChains'
    });
  }
  let activeChaosRecoveryTurns = 0;
  let hasChaosRecovery = false;
  for (const [index, chain] of actor.chaosRecoveryChains.entries()) {
    if (!chain || !Number.isInteger(chain.turns) || chain.turns < 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.chaosRecoveryChains[${index}].turns must be a nonnegative integer`, {
        actorId: String(actor.id), field: `chaosRecoveryChains[${index}].turns`
      });
    }
    if (chain.turns > 0) {
      hasChaosRecovery = true;
      activeChaosRecoveryTurns = Math.max(activeChaosRecoveryTurns, chain.turns);
      if (typeof chain.rate !== 'number' || !Number.isFinite(chain.rate) || chain.rate <= 0) {
        fail('NATIVE_TURN_CHAOS_RECOVERY_INPUT_INVALID',
          `${actor.id}.chaosRecoveryChains[${index}].rate must be explicit, finite and positive`, {
            actorId: String(actor.id), field: `chaosRecoveryChains[${index}].rate`, value: chain.rate
          });
      }
      const rawHealInput = actor.maxHP * chain.rate;
      if (!Number.isFinite(rawHealInput) || rawHealInput <= 0) {
        fail('NATIVE_TURN_CHAOS_RECOVERY_INPUT_INVALID',
          `${actor.id}.chaosRecoveryChains[${index}] raw heal input must remain finite and positive`, {
            actorId: String(actor.id), field: `chaosRecoveryChains[${index}].rawHealInput`, value: rawHealInput
          });
      }
    }
  }
  if (actor.chaosRecoveryTurns !== activeChaosRecoveryTurns) {
    fail('NATIVE_TURN_CHAOS_RECOVERY_INPUT_INVALID',
      `${actor.id}.chaosRecoveryTurns must equal the maximum active chain duration`, {
        actorId: String(actor.id), field: 'chaosRecoveryTurns',
        value: actor.chaosRecoveryTurns, expected: activeChaosRecoveryTurns
      });
  }

  if (typeof actor.witchHuntEnabled !== 'boolean') {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.witchHuntEnabled must be explicitly boolean`, {
      actorId: String(actor.id), field: 'witchHuntEnabled', value: actor.witchHuntEnabled
    });
  }
  const hasWitchHunt = actor.witchHuntEnabled;

  if (!Array.isArray(actor.blackSkyRainQueue)) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.blackSkyRainQueue must be an explicit array`, {
      actorId: String(actor.id), field: 'blackSkyRainQueue'
    });
  }
  const rainTargets = new Set();
  for (const [index, rain] of actor.blackSkyRainQueue.entries()) {
    if (!rain || typeof rain !== 'object' || Array.isArray(rain)
        || typeof rain.targetId !== 'string' || !rain.targetId.trim()
        || !Number.isInteger(rain.turnsRemaining) || rain.turnsRemaining < 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.blackSkyRainQueue[${index}] requires targetId and a nonnegative integer turnsRemaining`, {
        actorId: String(actor.id), field: `blackSkyRainQueue[${index}].turnsRemaining`
      });
    }
    if (rain.turnsRemaining > 0) {
      if (typeof rain.damage !== 'number' || !Number.isFinite(rain.damage) || rain.damage <= 0) {
        fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
          `${actor.id}.blackSkyRainQueue[${index}].damage must be explicit, finite and positive`, {
            actorId: String(actor.id), field: `blackSkyRainQueue[${index}].damage`, value: rain.damage
          });
      }
      if (typeof rain.poisonedMultiplier !== 'number' || !Number.isFinite(rain.poisonedMultiplier)
          || rain.poisonedMultiplier <= 0) {
        fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
          `${actor.id}.blackSkyRainQueue[${index}].poisonedMultiplier must be explicit, finite and positive`, {
            actorId: String(actor.id), field: `blackSkyRainQueue[${index}].poisonedMultiplier`,
            value: rain.poisonedMultiplier
          });
      }
      if (rainTargets.has(rain.targetId)) {
        fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
          `${actor.id}.blackSkyRainQueue cannot contain duplicate pending target IDs`, {
            actorId: String(actor.id), field: `blackSkyRainQueue[${index}].targetId`, targetId: rain.targetId
          });
      }
      rainTargets.add(rain.targetId);
    }
  }

  if (pending.length) {
    fail('NATIVE_TURN_OWNER_PHASE_UNRESOLVED',
      `actor ${actor.id} has caster-owned/delayed start effects whose phase ordering is not integrated: ${pending.join(', ')}`,
      { actorId: String(actor.id), pendingPhases: pending });
  }
  return {
    hasChaosRecovery,
    hasChaosEruption,
    hasWitchHunt,
    hasBlackSkyRain: actor.blackSkyRainQueue.some(rain => rain.turnsRemaining > 0)
  };
}

function validateBlackSkyRainResolutionInput(actor, roster) {
  const queue = actor.blackSkyRainQueue.filter(effect => effect.turnsRemaining > 0);
  if (!queue.length) return [];
  if (typeof actor.side !== 'string' || !actor.side.trim()) {
    fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
      `${actor.id}.side must be explicit to resolve caster-owned Black Sky rain`, {
        actorId: String(actor.id), field: 'side', value: actor.side
      });
  }
  const validatedTargets = [];
  for (const [index, effect] of queue.entries()) {
    const matches = roster.filter(unit => unit && String(unit.id) === effect.targetId);
    if (matches.length !== 1 || matches[0] === actor) {
      fail('NATIVE_TURN_BLACK_SKY_TARGET_INVALID',
        `${actor.id}.blackSkyRainQueue target must resolve to exactly one other combatant`, {
          actorId: String(actor.id), targetId: effect.targetId, field: `blackSkyRainQueue[${index}].targetId`,
          matchCount: matches.length
        });
    }
    const target = matches[0];
    if (typeof target.side !== 'string' || !target.side.trim() || target.side === actor.side) {
      fail('NATIVE_TURN_BLACK_SKY_TARGET_INVALID',
        `${target.id} must be an explicitly identified enemy of the rain owner`, {
          actorId: String(actor.id), targetId: String(target.id), field: 'side'
        });
    }
    if (typeof target.alive !== 'boolean') {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID', `${target.id}.alive must be explicit for Black Sky rain`, {
        actorId: String(actor.id), targetId: String(target.id), field: 'alive', value: target.alive
      });
    }
    // A dead/missing target is not silently used to consume a caster-owned
    // duration. Its exact discard/retention behavior is not in this audit.
    if (!target.alive) {
      fail('NATIVE_TURN_BLACK_SKY_TARGET_UNRESOLVED',
        `${target.id} is not alive; Black Sky queue expiry for defeated targets is unresolved`, {
          actorId: String(actor.id), targetId: String(target.id), field: 'alive', value: false
        });
    }
    if (typeof target.hp !== 'number' || !Number.isFinite(target.hp) || target.hp <= 0
        || typeof target.maxHP !== 'number' || !Number.isFinite(target.maxHP)
        || target.maxHP <= 0 || target.hp > target.maxHP) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        `${target.id} requires consistent positive HP/maxHP for Black Sky rain`, {
          actorId: String(actor.id), targetId: String(target.id), field: 'hp/maxHP'
        });
    }
    const hasPoisonTurns = Object.prototype.hasOwnProperty.call(target, 'poisonTurns');
    const hasPoisonedFlag = Object.prototype.hasOwnProperty.call(target, 'poisoned');
    if (!hasPoisonTurns && !hasPoisonedFlag) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        `${target.id} requires explicit Poison state for the Black Sky rain multiplier`, {
          actorId: String(actor.id), targetId: String(target.id), field: 'poisonTurns|poisoned'
        });
    }
    try {
      effects.isPoisonActive(target);
    } catch (error) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        `${target.id} has invalid or conflicting Poison state for the Black Sky rain multiplier`, {
          actorId: String(actor.id), targetId: String(target.id), field: 'poisonTurns|poisoned',
          causeCode: error && error.code || null
        });
    }
    if (typeof target.shield !== 'number' || !Number.isFinite(target.shield) || target.shield < 0
        || !Number.isInteger(target.reviveShieldTurns) || target.reviveShieldTurns < 0
        || typeof target.reviveShieldAmount !== 'number' || !Number.isFinite(target.reviveShieldAmount)
        || target.reviveShieldAmount < 0) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        `${target.id} requires explicit shield and Revive-shield ledgers for Black Sky rain`, {
          actorId: String(actor.id), targetId: String(target.id), field: 'shield/reviveShield'
        });
    }
    validateTargetShieldDamageState(actor, target, 'Black Sky rain');
    const targetClass = target.advanced_class_name || target.advancedClassName || target.class || target.role;
    if (typeof targetClass !== 'string' || !targetClass.trim()) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        `${target.id} requires explicit combat class for Black Sky rain lethal-hit handling`, {
          actorId: String(actor.id), targetId: String(target.id), field: 'class'
        });
    }
    if (targetClass === 'Saint' && typeof target.miracleThreadUsed !== 'boolean') {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        `${target.id}.miracleThreadUsed must be explicit for a Saint Black Sky rain target`, {
          actorId: String(actor.id), targetId: String(target.id), field: 'miracleThreadUsed'
        });
    }
    validatedTargets.push(target);
  }
  return validatedTargets;
}

function chaosEruptionValueType(value) {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  try {
    if (Array.isArray(value)) return 'array';
  } catch (_) {
    return 'reflection_error';
  }
  return typeof value;
}

function failChaosEruptionPreflight(field, valueType, targetIndex) {
  const details = { field, valueType };
  if (Number.isSafeInteger(targetIndex) && targetIndex >= 0) {
    details.targetIndex = targetIndex;
  }
  fail('NATIVE_TURN_CHAOS_ERUPTION_INPUT_INVALID',
    'Chaos Eruption preflight input is invalid', details);
}

function readOwnChaosEruptionProviderField(source, field) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(source, field);
  } catch (_) {
    failChaosEruptionPreflight(field, 'reflection_error');
  }
  if (!descriptor) failChaosEruptionPreflight(field, 'missing');
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    failChaosEruptionPreflight(field, 'accessor');
  }
  return descriptor.value;
}

function validateChaosEruptionInput(actor, roster, context, provider) {
  if (typeof provider !== 'function') {
    failChaosEruptionPreflight('chaosEruptionInputsProvider', 'missing');
  }

  let actorSide;
  let chaosRecoveryRate;
  let actorMaxHP;
  try {
    actorSide = actor.side;
    chaosRecoveryRate = actor.chaosRecoveryRate;
    actorMaxHP = actor.maxHP;
  } catch (_) {
    failChaosEruptionPreflight('actorState', 'reflection_error');
  }
  if (typeof actorSide !== 'string' || !actorSide.trim()) {
    failChaosEruptionPreflight('side', chaosEruptionValueType(actorSide));
  }
  if (typeof chaosRecoveryRate !== 'number' || !Number.isFinite(chaosRecoveryRate)
      || chaosRecoveryRate <= 0) {
    failChaosEruptionPreflight('chaosRecoveryRate', chaosEruptionValueType(chaosRecoveryRate));
  }

  let rawRecoveryInput;
  try {
    rawRecoveryInput = actorMaxHP * chaosRecoveryRate;
  } catch (_) {
    failChaosEruptionPreflight('chaosRecoveryRate', 'reflection_error');
  }
  if (!Number.isFinite(rawRecoveryInput) || rawRecoveryInput <= 0) {
    failChaosEruptionPreflight('chaosRecoveryRate', 'invalid_numeric_result');
  }

  let supplied;
  try {
    supplied = provider({
      roster: structuredClone(roster),
      actor: structuredClone(actor),
      enemies: structuredClone(roster.filter(unit => unit && unit.side !== actorSide)),
      context: structuredClone(context)
    });
  } catch (_) {
    // Provider code and clone failures are caller-controlled. Never retain an
    // exception, message, stack, cause, or arbitrary property from that path.
    failChaosEruptionPreflight('chaosEruptionInputsProvider', 'provider_error');
  }
  const suppliedType = chaosEruptionValueType(supplied);
  if (!supplied || typeof supplied !== 'object' || suppliedType === 'array'
      || suppliedType === 'reflection_error') {
    failChaosEruptionPreflight('chaosEruptionInputsProvider', suppliedType);
  }

  // Read only own data fields. A provider getter must not become a second
  // diagnostic channel or execute as a side effect of input validation.
  const slashBase = readOwnChaosEruptionProviderField(supplied, 'slashBase');
  const turnBonus = readOwnChaosEruptionProviderField(supplied, 'turnBonus');
  const evasionRolls = readOwnChaosEruptionProviderField(supplied, 'evasionRolls');
  if (typeof slashBase !== 'number' || !Number.isFinite(slashBase) || slashBase <= 0) {
    failChaosEruptionPreflight('slashBase', chaosEruptionValueType(slashBase));
  }
  if (typeof turnBonus !== 'number' || !Number.isFinite(turnBonus) || turnBonus <= 0) {
    failChaosEruptionPreflight('turnBonus', chaosEruptionValueType(turnBonus));
  }
  const evasionRollsType = chaosEruptionValueType(evasionRolls);
  if (!evasionRolls || typeof evasionRolls !== 'object'
      || evasionRollsType === 'array' || evasionRollsType === 'reflection_error') {
    failChaosEruptionPreflight('evasionRolls', evasionRollsType);
  }
  const rawDamage = 10 * slashBase * turnBonus * 0.5;
  if (!Number.isFinite(rawDamage) || rawDamage <= 0) {
    failChaosEruptionPreflight('rawDamage', 'invalid_numeric_result');
  }

  let enemies;
  try {
    enemies = roster.filter(unit => unit && String(unit.side) !== actorSide);
  } catch (_) {
    failChaosEruptionPreflight('recipientRoster', 'reflection_error');
  }

  // Pass only the own-data evasion outcomes required by living Assassins.
  // Never clone the provider-controlled map: unrelated enumerable getters and
  // inherited booleans must not execute or silently change after cloning.
  const copiedEvasionRolls = Object.create(null);
  for (let targetIndex = 0; targetIndex < enemies.length; targetIndex += 1) {
    const target = enemies[targetIndex];
    let targetSide;
    let targetId;
    let alive;
    let hp;
    let maxHP;
    let shield;
    let reviveShieldTurns;
    let reviveShieldAmount;
    try {
      targetSide = target.side;
      targetId = target.id;
      alive = target.alive;
    } catch (_) {
      failChaosEruptionPreflight('recipientState', 'reflection_error', targetIndex);
    }

    let targetIdKey = '';
    try {
      targetIdKey = targetId == null ? '' : String(targetId).trim();
    } catch (_) {
      failChaosEruptionPreflight('side/id', 'reflection_error', targetIndex);
    }
    if (typeof targetSide !== 'string' || !targetSide.trim() || !targetIdKey) {
      failChaosEruptionPreflight('side/id', 'invalid_identity', targetIndex);
    }
    if (typeof alive !== 'boolean') {
      failChaosEruptionPreflight('alive', chaosEruptionValueType(alive), targetIndex);
    }
    if (!alive) continue;

    // Dead recipients are excluded before any HP/shield ledger is inspected.
    // These fields are irrelevant to this action for a non-living target.
    try {
      hp = target.hp;
      maxHP = target.maxHP;
      shield = target.shield;
      reviveShieldTurns = target.reviveShieldTurns;
      reviveShieldAmount = target.reviveShieldAmount;
    } catch (_) {
      failChaosEruptionPreflight('recipientState', 'reflection_error', targetIndex);
    }

    if (typeof hp !== 'number' || !Number.isFinite(hp) || hp <= 0
        || typeof maxHP !== 'number' || !Number.isFinite(maxHP)
        || maxHP <= 0 || hp > maxHP) {
      failChaosEruptionPreflight('hp/maxHP', 'invalid_numeric_state', targetIndex);
    }
    if (typeof shield !== 'number' || !Number.isFinite(shield) || shield < 0
        || !Number.isInteger(reviveShieldTurns) || reviveShieldTurns < 0
        || typeof reviveShieldAmount !== 'number' || !Number.isFinite(reviveShieldAmount)
        || reviveShieldAmount < 0) {
      failChaosEruptionPreflight('shield/reviveShield', 'invalid_numeric_state', targetIndex);
    }

    try {
      validateTargetShieldDamageState(actor, target, 'Chaos Eruption');
    } catch (_) {
      // This shared validator serves other mechanics and includes IDs in its
      // current diagnostics. Collapse it to the stable recipient index.
      failChaosEruptionPreflight('shieldDamageState', 'unresolved', targetIndex);
    }

    let targetClass;
    try {
      targetClass = target.advanced_class_name || target.advancedClassName || target.class || target.role;
    } catch (_) {
      failChaosEruptionPreflight('class', 'reflection_error', targetIndex);
    }
    if (typeof targetClass !== 'string' || !targetClass.trim()) {
      failChaosEruptionPreflight('class', chaosEruptionValueType(targetClass), targetIndex);
    }
    if (targetClass === 'Saint') {
      let miracleThreadUsed;
      try {
        miracleThreadUsed = target.miracleThreadUsed;
      } catch (_) {
        failChaosEruptionPreflight('miracleThreadUsed', 'reflection_error', targetIndex);
      }
      if (typeof miracleThreadUsed !== 'boolean') {
        failChaosEruptionPreflight('miracleThreadUsed',
          chaosEruptionValueType(miracleThreadUsed), targetIndex);
      }
    }
    if (targetClass === 'Assassin') {
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(evasionRolls, targetIdKey);
      } catch (_) {
        failChaosEruptionPreflight('evasionRolls', 'reflection_error', targetIndex);
      }
      // An absent own descriptor is unresolved even if the prototype happens
      // to provide a Boolean. Accessors are rejected without invoking them.
      if (!descriptor) {
        failChaosEruptionPreflight('evasionRolls', 'missing', targetIndex);
      }
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        failChaosEruptionPreflight('evasionRolls', 'accessor', targetIndex);
      }
      const evasionOutcome = descriptor.value;
      if (typeof evasionOutcome !== 'boolean') {
        failChaosEruptionPreflight('evasionRolls', chaosEruptionValueType(evasionOutcome), targetIndex);
      }
      try {
        Object.defineProperty(copiedEvasionRolls, targetIdKey, {
          value: evasionOutcome,
          enumerable: true,
          configurable: true,
          writable: true
        });
      } catch (_) {
        failChaosEruptionPreflight('evasionRolls', 'reflection_error', targetIndex);
      }
    }
  }
  return { slashBase, turnBonus, evasionRolls: copiedEvasionRolls, enemies };
}

function validateChaosRecoveryMultiplierInputs(actor, roster, context, provider, {
  hasChaosRecovery, hasChaosEruption, chaosEruptionInput
} = {}) {
  if (!hasChaosRecovery && !hasChaosEruption) return null;

  // Build the exact owner-start projection on clones. The multiplier is
  // requested after target-owned DOTs (and after a due Eruption has created
  // its chain), but before the real branch has consumed any status or queue.
  const projectedRoster = structuredClone(roster);
  const projectedActor = byId(projectedRoster, actor.id);
  effects.tickStartOfOwnerTurn(projectedActor, { burnOutgoingPenaltyForAction: false });
  if (!projectedActor.alive || !(projectedActor.hp > 0)) return [];

  if (hasChaosEruption) {
    if (!chaosEruptionInput) {
      failChaosEruptionPreflight('chaosEruptionInputs', 'missing');
    }
    const projectedEnemies = projectedRoster.filter(unit => unit.side !== projectedActor.side);
    const expectedEventCount = projectedEnemies.filter(unit => unit.alive === true).length;
    const result = effects.resolveChaosEruption(projectedActor, projectedEnemies,
      chaosEruptionInput.slashBase, chaosEruptionInput.turnBonus,
      { evasionRolls: chaosEruptionInput.evasionRolls });
    if (!result || result.fired !== true || !Array.isArray(result.events)
        || result.events.length !== expectedEventCount) {
      fail('NATIVE_TURN_CHAOS_ERUPTION_RESOLUTION_INVARIANT',
        'Chaos Eruption did not return one event per live enemy in its validated owner-start projection', {
          expectedEventCount,
          observedEventCount: Array.isArray(result?.events) ? result.events.length : null,
          resolutionFired: result?.fired === true
        });
    }
  }

  const hasProjectedRecovery = projectedActor.chaosRecoveryChains.some(chain => chain.turns > 0);
  if (!hasProjectedRecovery) return [];
  if (typeof provider !== 'function') {
    fail('NATIVE_TURN_CHAOS_RECOVERY_INPUT_INVALID',
      'chaosRecoveryHealMultiplierProvider is required for every active Recovery chain', {
        actorId: String(actor.id), field: 'chaosRecoveryHealMultiplierProvider'
      });
  }

  const multipliers = [];
  for (const [chainIndex, chain] of projectedActor.chaosRecoveryChains.entries()) {
    if (chain.turns <= 0) continue;
    // Supply the same integer raw-heal amount the effect kernel will use;
    // callers must not derive a multiplier from an unrounded approximation.
    const rawHeal = jsRound(projectedActor.maxHP * chain.rate);
    const declared = provider({
      roster: structuredClone(projectedRoster),
      actor: structuredClone(projectedActor),
      chain: structuredClone(chain),
      chainIndex,
      rawHeal,
      context: structuredClone(context),
      stage: 'pre_poison'
    });
    if (!declared || typeof declared !== 'object' || Array.isArray(declared)
        || declared.complete !== true || declared.stage !== 'pre_poison'
        || typeof declared.multiplier !== 'number' || !Number.isFinite(declared.multiplier)
        || declared.multiplier <= 0) {
      fail('NATIVE_TURN_CHAOS_RECOVERY_INPUT_INVALID',
        'Chaos Recovery requires a complete positive current pre-Poison heal multiplier for every active chain', {
          actorId: String(actor.id), field: `chaosRecoveryHealMultiplierProvider[${chainIndex}]`, value: declared
        });
    }
    multipliers[chainIndex] = declared.multiplier;
  }
  return multipliers;
}

function validateMeteorResolutionInput(actor, roster) {
  if (!actor.meteorQueue.length) return [];
  const ownerFields = ['attackCore', 'attackEquipment', 'petAttackContribution'];
  for (const field of ownerFields) {
    if (typeof actor[field] !== 'number' || !Number.isFinite(actor[field]) || actor[field] < 0) {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID', `${actor.id}.${field} must be explicit, finite and nonnegative for Meteor Sigil`, {
        actorId: String(actor.id), field, value: actor[field]
      });
    }
  }
  actor.meteorQueue.forEach((meteor, index) => {
    const target = roster.find(unit => String(unit.id) === meteor.targetId);
    if (!target || target === actor) {
      fail('NATIVE_TURN_METEOR_TARGET_INVALID',
        `${actor.id}.meteorQueue[${index}] must reference one other combatant in the current roster`, {
          actorId: String(actor.id), field: `meteorQueue[${index}].targetId`, targetId: meteor.targetId
        });
    }
    if (typeof target.alive !== 'boolean') {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID', `${target.id}.alive must be explicit for Meteor Sigil`, {
        actorId: String(actor.id), targetId: String(target.id), field: 'alive', value: target.alive
      });
    }
    if (!target.alive) return;

    for (const field of ['defenseCore', 'defenseEquipment', 'petDefenseContribution', 'shield']) {
      if (typeof target[field] !== 'number' || !Number.isFinite(target[field]) || target[field] < 0) {
        fail('NATIVE_TURN_METEOR_INPUT_INVALID', `${target.id}.${field} must be explicit, finite and nonnegative for Meteor Sigil`, {
          actorId: String(actor.id), targetId: String(target.id), field, value: target[field]
        });
      }
    }
    if (typeof target.hp !== 'number' || !Number.isFinite(target.hp) || target.hp <= 0
        || typeof target.maxHP !== 'number' || !Number.isFinite(target.maxHP)
        || target.maxHP <= 0 || target.hp > target.maxHP) {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID', `${target.id} requires consistent positive HP/maxHP for Meteor Sigil`, {
        actorId: String(actor.id), targetId: String(target.id), field: 'hp/maxHP'
      });
    }
    if (!Number.isInteger(target.reviveShieldTurns) || target.reviveShieldTurns < 0
        || typeof target.reviveShieldAmount !== 'number' || !Number.isFinite(target.reviveShieldAmount)
        || target.reviveShieldAmount < 0) {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID', `${target.id} requires explicit revive-shield ledgers for Meteor Sigil`, {
        actorId: String(actor.id), targetId: String(target.id), field: 'reviveShieldTurns/reviveShieldAmount'
      });
    }
    validateTargetShieldDamageState(actor, target, 'Meteor Sigil');
    const targetClass = target.advanced_class_name || target.advancedClassName || target.class || target.role;
    if (targetClass === 'Saint' && typeof target.miracleThreadUsed !== 'boolean') {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID', `${target.id}.miracleThreadUsed must be explicit for a Saint Meteor target`, {
        actorId: String(actor.id), targetId: String(target.id), field: 'miracleThreadUsed'
      });
    }
    const attackerScore = actor.attackCore + 0.5 * actor.attackEquipment;
    const defenderScore = target.defenseCore + 0.5 * target.defenseEquipment;
    const attackerWins = attackerScore > defenderScore;
    const base = attackerWins
      ? actor.attackCore + actor.attackEquipment + actor.petAttackContribution
      : 0.5 * (actor.attackCore + actor.attackEquipment) + actor.petAttackContribution;
    const damageInput = base * meteor.multiplier;
    if (![attackerScore, defenderScore, base, damageInput].every(Number.isFinite) || damageInput < 0) {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID', `${actor.id} Meteor damage arithmetic must remain finite and nonnegative`, {
        actorId: String(actor.id), targetId: String(target.id), field: `meteorQueue[${index}].damageInput`
      });
    }
  });
}

function validateWitchHuntResolutionInput(actor, roster) {
  let actorState;
  try {
    // Snapshot the owner through own data descriptors before class/resource
    // resolution. This keeps an accessor/inherited class or slot flag from
    // running ahead of the owner-start preflight.
    actorState = effects.inspectWitchHuntParticipantState(actor);
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      'Witch Hunt owner fields must be own data values before owner-start work', {
        field: error.field || null, reason: error.reason || 'invalid_value'
      });
  }
  if (actorState.combatClass !== 'Inquisitor') {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      `Witch Hunt is only integrated for an explicitly identified Inquisitor owner; received ${actorState.combatClass || 'unknown class'}`,
      { actorId: String(actorState.id), field: 'class', value: actorState.combatClass });
  }
  try {
    advancedResource.previewInquisitorZealOwnerTurnGain(actor);
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_RESOURCE_INPUT_INVALID',
      `${actorState.id} requires a valid explicit Zeal ledger for the captured Inquisitor owner-turn gain`, {
        actorId: String(actorState.id), causeCode: error.code || null, cause: error.message,
        resourceNames: error.resourceNames || null, resource: error.resource, max: error.max
      });
  }

  // Read only the exact two real participants. Vacant padded initiative slots
  // are inspected through their optional own-data flag, never ordinary [[Get]].
  let realRoster;
  try {
    realRoster = roster.filter(unit => !effects.inspectWitchHuntSlotVacant(unit));
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      'Witch Hunt roster slot flags must be own data values before participant resolution', {
        field: error.field || 'slotVacant', reason: error.reason || 'invalid_value'
      });
  }
  if (actorState.slotVacant || typeof actorState.side !== 'string'
      || !actorState.side.trim() || realRoster.length !== 2) {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      'Witch Hunt is capture-backed only for exactly one real combatant per side; vacant initiative positions do not count as participants', {
        actorId: String(actorState.id), field: 'roster/side',
        rosterSize: realRoster.length, paddedRosterSize: roster.length, side: actorState.side
      });
  }
  let participantStates;
  try {
    participantStates = realRoster.map(unit => ({
      unit,
      state: unit === actor ? actorState : effects.inspectWitchHuntParticipantState(unit)
    }));
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED',
      'Witch Hunt participant state must be captured through own data descriptors before owner-start work', {
        field: error.field || null, reason: error.reason || 'invalid_value'
      });
  }
  const allies = participantStates.filter(row => row.state.side === actorState.side);
  const enemies = participantStates.filter(row =>
    typeof row.state.side === 'string' && row.state.side !== actorState.side);
  if (allies.length !== 1 || allies[0].unit !== actor || enemies.length !== 1) {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      'Witch Hunt target eligibility is only established for one owner versus one opposing combatant', {
        actorId: String(actorState.id), field: 'roster',
        allyCount: allies.length, enemyCount: enemies.length
      });
  }

  const { unit: target, state: targetState } = enemies[0];
  if (targetState.alive !== true || typeof targetState.hp !== 'number'
      || !Number.isFinite(targetState.hp) || targetState.hp <= 0
      || typeof targetState.maxHP !== 'number' || !Number.isFinite(targetState.maxHP)
      || targetState.maxHP <= 0 || targetState.hp > targetState.maxHP) {
    fail('NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED',
      `${targetState.id} requires a live, internally consistent target HP state`, {
        actorId: String(actorState.id), targetId: String(targetState.id), field: 'hp/maxHP/alive'
      });
  }
  try {
    // The counter must be an own writable data property before Zeal gain,
    // target DOTs or any other owner-start state can be mutated.
    effects.validateWitchHuntMarkState(target);
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_MARK_STATE_UNRESOLVED',
      `${targetState.id}.witchMarks must be an own writable integer from 0 through 9 before the owner-start mark tick`, {
        actorId: String(actorState.id), targetId: String(targetState.id), field: 'witchMarks',
        reason: error.reason || 'invalid_value'
      });
  }

  const layerFields = [
    'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
    'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
    'radiantGuardShieldLayer', 'sacredOathShieldLayer',
    'radiantGuardSacredOathBundle'
  ];
  const activeLayerFields = layerFields.filter(field => targetState[field] != null);
  if (typeof targetState.shield !== 'number' || !Number.isFinite(targetState.shield)
      || targetState.shield !== 0 || activeLayerFields.length
      || targetState.manaShieldTurns !== 0
      || targetState.reviveShieldAmount !== 0 || targetState.reviveShieldTurns !== 0) {
    fail('NATIVE_TURN_WITCH_HUNT_SHIELD_UNRESOLVED',
      `${targetState.id} has a shield layer or nonzero shield state; Witch Hunt shield interaction is not capture-validated`, {
        actorId: String(actorState.id), targetId: String(targetState.id), field: 'shield/layers',
        activeLayerFields, shield: targetState.shield,
        manaShieldTurns: targetState.manaShieldTurns,
        reviveShieldAmount: targetState.reviveShieldAmount,
        reviveShieldTurns: targetState.reviveShieldTurns
      });
  }

  if (typeof targetState.combatClass !== 'string' || !targetState.combatClass.trim()) {
    fail('NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED',
      `${targetState.id} requires an explicit class for lethal-hit handling`, {
        actorId: String(actorState.id), targetId: String(targetState.id), field: 'class'
      });
  }
  const expectedDamage = jsRound(targetState.maxHP * 0.30);
  if (targetState.combatClass === 'Saint' && expectedDamage >= targetState.hp
      && targetState.miracleThreadUsed !== true) {
    fail('NATIVE_TURN_WITCH_HUNT_LETHAL_SAINT_UNRESOLVED',
      `${targetState.id} could trigger Miracle Thread from a lethal Witch Hunt; this interaction is not capture-validated`, {
        actorId: String(actorState.id), targetId: String(targetState.id), field: 'miracleThreadUsed',
        expectedDamage, targetHP: targetState.hp, miracleThreadUsed: targetState.miracleThreadUsed
      });
  }
  return target;
}

/**
 * Create a native target-owner turn lifecycle.
 *
 * The parts 19–20 audit (10,165 matches) and a separate 12-match complete-log
 * cohort both observe target-owned DOT rows before co-occurring stun_skip rows.
 * The 12-match cohort has 41 DOT/Stun overlaps with every DOT row before Stun,
 * and no reverse ordering among Frostfire -> Poison -> Burn -> Bleed. This
 * adapter resolves the capture-audited Meteor Sigil delayed explosion before
 * the target-owned DOT sequence, and adds a bounded 1v1 Inquisitor Witch Hunt
 * mark tick after those DOTs. Chaos and Black Sky retain their separately
 * gated paths. Witch Hunt is blocked with
 * Stun/Meteor/Black-Sky/Chaos overlap, any shielded target, lethal Saint
 * interaction, or larger rosters. Reactions and universal cleanup remain
 * caller-blocked.
 */
function createNativeTurnLifecycle({
  burnOutgoingPenaltyForActionProvider = null,
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null
} = {}) {
  if (burnOutgoingPenaltyForActionProvider != null
      && typeof burnOutgoingPenaltyForActionProvider !== 'function') {
    throw new TypeError('burnOutgoingPenaltyForActionProvider must be a function or null');
  }
  if (chaosEruptionInputsProvider != null && typeof chaosEruptionInputsProvider !== 'function') {
    throw new TypeError('chaosEruptionInputsProvider must be a function or null');
  }
  if (chaosRecoveryHealMultiplierProvider != null && typeof chaosRecoveryHealMultiplierProvider !== 'function') {
    throw new TypeError('chaosRecoveryHealMultiplierProvider must be a function or null');
  }

  function validateActorState(actor, actorId) {
    const dotOwnerStartTicksApplied = effects.inspectDotOwnerStartTicksApplied(actor, {
      requireWritable: true,
      errorCode: 'NATIVE_TURN_DOT_PHASE_STATE_INVALID'
    }).value;
    if (typeof actor.alive !== 'boolean'
        || typeof actor.hp !== 'number' || !Number.isFinite(actor.hp)
        || typeof actor.maxHP !== 'number' || !Number.isFinite(actor.maxHP) || actor.maxHP <= 0
        || actor.hp < 0 || actor.hp > actor.maxHP || actor.alive !== (actor.hp > 0)) {
      fail('NATIVE_TURN_ACTOR_STATE_INVALID',
        `actor ${actorId} requires consistent explicit alive/HP/maxHP state`, { actorId: String(actorId) });
    }
    const counters = Object.create(null);
    for (const key of ['poisonTurns', 'bleedStacks', 'bleedTurns', 'burnTurns', 'stunTurns']) {
      counters[key] = validateCounter(actor, key);
    }
    let frostfireDescriptor;
    try {
      frostfireDescriptor = Object.getOwnPropertyDescriptor(actor, 'frostfireEffects');
    } catch (_reflectionError) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire state is invalid', {
        actorId: String(actor.id), field: 'frostfireEffects'
      });
    }
    if (!frostfireDescriptor
        || !Object.prototype.hasOwnProperty.call(frostfireDescriptor, 'value')
        || !Array.isArray(frostfireDescriptor.value)) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire state must be an own array', {
        actorId: String(actor.id), field: 'frostfireEffects'
      });
    }
    const frostfire = frostfireDescriptor.value;
    let frostfireLengthDescriptor;
    try {
      frostfireLengthDescriptor = Object.getOwnPropertyDescriptor(frostfire, 'length');
    } catch (_reflectionError) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire array length is invalid', {
        actorId: String(actor.id), field: 'frostfireEffects'
      });
    }
    if (!frostfireLengthDescriptor
        || !Object.prototype.hasOwnProperty.call(frostfireLengthDescriptor, 'value')
        || !Number.isSafeInteger(frostfireLengthDescriptor.value)
        || frostfireLengthDescriptor.value < 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire array length is invalid', {
        actorId: String(actor.id), field: 'frostfireEffects'
      });
    }
    const frostfireCounters = [];
    for (let index = 0; index < frostfireLengthDescriptor.value; index += 1) {
      let slot;
      try {
        slot = Object.getOwnPropertyDescriptor(frostfire, String(index));
      } catch (_reflectionError) {
        fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire row is invalid', {
          actorId: String(actor.id), field: 'frostfireEffects[' + index + ']'
        });
      }
      if (!slot || !Object.prototype.hasOwnProperty.call(slot, 'value')
          || !slot.value || typeof slot.value !== 'object' || Array.isArray(slot.value)) {
        fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire row is invalid', {
          actorId: String(actor.id), field: 'frostfireEffects[' + index + ']'
        });
      }
      const counters = {};
      for (const field of ['remainingDamage', 'turnsRemaining']) {
        let descriptor;
        try {
          descriptor = Object.getOwnPropertyDescriptor(slot.value, field);
        } catch (_reflectionError) {
          fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire row is invalid', {
            actorId: String(actor.id), field: 'frostfireEffects[' + index + ']'
          });
        }
        if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
            || !Number.isSafeInteger(descriptor.value) || descriptor.value < 0) {
          fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire row is invalid', {
            actorId: String(actor.id), field: 'frostfireEffects[' + index + ']'
          });
        }
        counters[field] = descriptor.value;
      }
      frostfireCounters.push(counters);
    }
    const activeFrostfireCount = frostfireCounters.filter(row =>
      row.turnsRemaining > 0 && row.remainingDamage > 0).length;
    if (activeFrostfireCount > 1) {
      fail('NATIVE_TURN_FROSTFIRE_STACK_STATE_UNSUPPORTED',
        'actor has multiple active Frostfire effects; captured reapplication behavior refreshes one target-scoped effect', {
          actorId: String(actor.id), activeEffects: activeFrostfireCount
        });
    }
    validateOwnerEndState(actor);
    return {
      dotOwnerStartTicksApplied,
      stunTurns: counters.stunTurns.value,
      stunTurnsWritable: counters.stunTurns.writable
    };
  }

  function preflightSupportShieldOwnerStartMutations(actor, {
    radiantGuard = null,
    supportBundle = null,
    sacredOath = null,
    divineBarrier = null
  } = {}) {
    const aggregateShieldWillChange = Boolean(
      radiantGuard?.remaining > 0 || supportBundle?.remaining > 0
        || sacredOath?.remaining > 0
        || (divineBarrier?.remaining > 0 && divineBarrier.recipientOwnerTurnsRemaining <= 1)
    );
    const activeExpiries = Boolean(
      aggregateShieldWillChange || divineBarrier?.remaining > 0
    );
    if (!activeExpiries) return null;

    const snapshots = [];
    const seen = new Map();

    function captureOwnData(target, field, label, {
      required = true,
      requireWritable = false
    } = {}) {
      if (!target || (typeof target !== 'object' && typeof target !== 'function')) {
        fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
          'Support-shield owner-start operand must be an inspectable own data property', {
            field: label, reason: 'target_not_object'
          });
      }
      let byField = seen.get(target);
      if (!byField) {
        byField = new Map();
        seen.set(target, byField);
      }
      const existing = byField.get(field);
      if (existing) {
        if (requireWritable && (!existing.present || existing.writable !== true)) {
          fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
            'Every support-shield owner-start write destination must be writable before any ledger mutation', {
              field: label, reason: existing.present ? 'not_writable' : 'missing_own_data'
            });
        }
        return existing.present ? existing.value : undefined;
      }

      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(target, field);
      } catch (_reflectionError) {
        fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
          'Support-shield owner-start operand must be an inspectable own data property', {
            field: label, reason: 'reflection_failure'
          });
      }
      if (!descriptor) {
        if (required) {
          fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
            'Support-shield owner-start operand must be an inspectable own data property', {
              field: label, reason: 'missing_own_data'
            });
        }
        const missing = {
          target, field, label, present: false, writable: false,
          enumerable: false, configurable: false, requireWritable
        };
        byField.set(field, missing);
        snapshots.push(missing);
        return undefined;
      }
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
          'Support-shield owner-start operand must be an own data property, not an accessor', {
            field: label, reason: 'accessor'
          });
      }
      if (requireWritable && descriptor.writable !== true) {
        fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
          'Every support-shield owner-start write destination must be writable before any ledger mutation', {
            field: label, reason: 'not_writable'
          });
      }
      const snapshot = {
        target,
        field,
        label,
        present: true,
        value: descriptor.value,
        writable: descriptor.writable === true,
        enumerable: descriptor.enumerable === true,
        configurable: descriptor.configurable === true,
        requireWritable
      };
      byField.set(field, snapshot);
      snapshots.push(snapshot);
      return descriptor.value;
    }

    const shield = captureOwnData(actor, 'shield', 'shield', {
      required: true,
      requireWritable: aggregateShieldWillChange
    });
    const unitId = captureOwnData(actor, 'id', 'id', { required: true });
    let reviveShieldAmount;
    let reviveShieldTurns;

    const sourceSpecs = [
      {
        field: 'oathShieldLayer',
        required: false,
        ledgerKey: 'oathshield',
        nested: ['remaining', 'turnsRemaining', 'capacity']
      },
      {
        field: 'manaShieldLayer',
        required: false,
        ledgerKey: 'mana_shield',
        nested: ['remaining', 'grantedTotal', 'turnsRemaining']
      },
      {
        field: 'divineBarrierLayer',
        required: true,
        ledgerKey: 'divine_barrier',
        requireWritable: Boolean(divineBarrier?.remaining > 0
          && divineBarrier.recipientOwnerTurnsRemaining <= 1),
        nested: ['remaining', 'grantedTotal', 'applierId', 'recipientOwnerTurnsRemaining', 'expiryClock']
      },
      {
        field: 'runicMomentumLayer',
        required: false,
        ledgerKey: 'runic_momentum',
        nested: ['remaining', 'grantedTotal', 'applierId', 'expiryClock']
      },
      {
        field: 'runeboundSlashLayer',
        required: false,
        ledgerKey: 'runebound_slash',
        nested: ['remaining', 'grantedTotal', 'applierId', 'expiryClock']
      },
      {
        field: 'radiantGuardShieldLayer',
        required: true,
        ledgerKey: 'radiant_guard',
        requireWritable: Boolean(radiantGuard?.remaining > 0),
        nested: ['remaining', 'grantedTotal', 'rate', 'applierId', 'expiryClock']
      },
      {
        field: 'sacredOathShieldLayer',
        required: true,
        ledgerKey: 'sacred_oath',
        requireWritable: Boolean(sacredOath?.remaining > 0),
        nested: ['remaining', 'grantedTotal', 'rate', 'applierId', 'recipientOwnerTurnsRemaining', 'expiryClock']
      },
      {
        field: 'radiantGuardSacredOathBundle',
        required: true,
        ledgerKey: 'radiant_guard_sacred_oath_bundle',
        requireWritable: Boolean(supportBundle?.remaining > 0),
        nested: ['remaining', 'grantedTotal', 'applierId', 'componentAllocation', 'expiryClock', 'components']
      },
      {
        field: 'coGrantShieldBundle',
        required: false,
        ledgerKey: 'runic_skill_cogrant_bundle',
        nested: ['remaining', 'grantedTotal', 'applierId', 'kind', 'componentAllocation', 'expiryClock', 'components']
      }
    ];

    const sourceRefs = Object.create(null);
    const detachedSources = Object.create(null);
    const detachedLedgerInput = {
      id: unitId,
      shield,
      reviveShieldAmount: reviveShieldAmount == null ? 0 : reviveShieldAmount,
      reviveShieldTurns: reviveShieldTurns == null ? 0 : reviveShieldTurns
    };

    for (const spec of sourceSpecs) {
      const layer = captureOwnData(actor, spec.field, spec.field, {
        required: spec.required,
        requireWritable: spec.requireWritable === true
      });
      sourceRefs[spec.field] = layer;
      if (layer == null) {
        detachedSources[spec.field] = layer;
        if (spec.required && layer === undefined) {
          fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
            'Support-shield owner-start source ledger must be explicitly present', {
              field: spec.field, reason: 'missing_own_data'
            });
        }
        detachedLedgerInput[spec.field] = layer;
        continue;
      }
      if (typeof layer !== 'object' || Array.isArray(layer)) {
        fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
          'Support-shield owner-start source ledger must be a record', {
            field: spec.field, reason: 'not_record'
          });
      }
      const detachedLayer = {};
      for (const nestedField of spec.nested) {
        const requireClockWrite = spec.field === 'divineBarrierLayer'
          && nestedField === 'recipientOwnerTurnsRemaining'
          && divineBarrier?.remaining > 0
          && divineBarrier.recipientOwnerTurnsRemaining > 1;
        const value = captureOwnData(layer, nestedField, spec.field + '.' + nestedField, {
          required: true,
          requireWritable: requireClockWrite
        });
        detachedLayer[nestedField] = value;
      }

      if (spec.field === 'radiantGuardSacredOathBundle' || spec.field === 'coGrantShieldBundle') {
        const components = detachedLayer.components;
        if (!Array.isArray(components)) {
          fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
            'Support-shield owner-start composite components must be an own array', {
              field: spec.field + '.components', reason: 'not_array'
            });
        }
        const componentLength = captureOwnData(components, 'length', spec.field + '.components.length', {
          required: true
        });
        if (componentLength !== 2) {
          fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
            'Support-shield owner-start composite requires its exact two captured components', {
              field: spec.field + '.components.length', reason: 'component_count_mismatch'
            });
        }
        const detachedComponents = [];
        for (let index = 0; index < 2; index += 1) {
          const component = captureOwnData(components, String(index),
            spec.field + '.components[' + index + ']', { required: true });
          if (!component || typeof component !== 'object' || Array.isArray(component)) {
            fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
              'Support-shield owner-start component must be an own data record', {
                field: spec.field + '.components[' + index + ']', reason: 'not_record'
              });
          }
          detachedComponents.push({
            source: captureOwnData(component, 'source', spec.field + '.components[' + index + '].source', { required: true }),
            rate: captureOwnData(component, 'rate', spec.field + '.components[' + index + '].rate', { required: true }),
            granted: captureOwnData(component, 'granted', spec.field + '.components[' + index + '].granted', { required: true })
          });
        }
        detachedLayer.components = detachedComponents;
      }
      detachedSources[spec.field] = detachedLayer;
      detachedLedgerInput[spec.field] = detachedLayer;
    }

    // Keep the clock/Revive descriptors after every nested source descriptor.
    // A later Proxy reflection trap can therefore run after the source
    // operands have already been checked in a verification sweep.
    reviveShieldAmount = captureOwnData(actor, 'reviveShieldAmount', 'reviveShieldAmount', {
      required: false
    });
    reviveShieldTurns = captureOwnData(actor, 'reviveShieldTurns', 'reviveShieldTurns', {
      required: false
    });
    detachedLedgerInput.reviveShieldAmount = reviveShieldAmount == null ? 0 : reviveShieldAmount;
    detachedLedgerInput.reviveShieldTurns = reviveShieldTurns == null ? 0 : reviveShieldTurns;

    // The canonical shield-ledger validator now runs only over detached
    // snapshots. No accessor or later branch read can replace the operands
    // that determine the owner-start expiry result.
    let ledger;
    try {
      ledger = effects.inspectShieldLedger(detachedLedgerInput);
    } catch (_ledgerError) {
      fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
        'Support-shield owner-start ledger changed or is incomplete before its write plan was committed', {
          field: 'shieldLedger', reason: 'detached_ledger_invalid'
        });
    }

    function snapshotValidatedState(spec, state, requiredFields) {
      const layer = sourceRefs[spec.field];
      const captured = detachedSources[spec.field];
      if (state == null) {
        if (layer != null) {
          fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
            'Support-shield owner-start source differs from its validated owner-start state', {
              field: spec.field, reason: 'source_changed_after_validation'
            });
        }
        return null;
      }
      if (!layer || layer !== state.layer || !captured) {
        fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
          'Support-shield owner-start source identity changed after lifecycle validation', {
            field: spec.field, reason: 'source_identity_changed'
          });
      }
      for (const field of requiredFields) {
        if (captured[field] !== state[field]) {
          fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
            'Support-shield owner-start nested operand changed after lifecycle validation', {
              field: spec.field + '.' + field, reason: 'operand_changed_after_validation'
            });
        }
      }
      return {
        layer,
        ...Object.fromEntries(requiredFields.map(field => [field, captured[field]]))
      };
    }

    const radiantGuardSnapshot = snapshotValidatedState(
      sourceSpecs.find(spec => spec.field === 'radiantGuardShieldLayer'),
      radiantGuard,
      ['remaining', 'grantedTotal', 'rate', 'applierId', 'expiryClock']
    );
    const supportBundleSnapshot = snapshotValidatedState(
      sourceSpecs.find(spec => spec.field === 'radiantGuardSacredOathBundle'),
      supportBundle,
      ['remaining', 'grantedTotal', 'applierId', 'componentAllocation', 'expiryClock']
    );
    const sacredOathSnapshot = snapshotValidatedState(
      sourceSpecs.find(spec => spec.field === 'sacredOathShieldLayer'),
      sacredOath,
      ['remaining', 'grantedTotal', 'rate', 'applierId', 'recipientOwnerTurnsRemaining', 'expiryClock']
    );
    const divineBarrierSnapshot = snapshotValidatedState(
      sourceSpecs.find(spec => spec.field === 'divineBarrierLayer'),
      divineBarrier,
      ['remaining', 'grantedTotal', 'applierId', 'recipientOwnerTurnsRemaining', 'expiryClock']
    );

    const expiryPlan = effects.createSupportShieldOwnerStartExpiryPlan(actor, {
      unitId,
      shield,
      reviveShieldAmount,
      reviveShieldTurns,
      sourceRefs,
      ledger,
      radiantGuard: radiantGuardSnapshot,
      supportBundle: supportBundleSnapshot,
      sacredOath: sacredOathSnapshot,
      divineBarrier: divineBarrierSnapshot
    });

    function verifyDescriptorSnapshot(snapshot) {
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(snapshot.target, snapshot.field);
      } catch (_reflectionError) {
        fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
          'Support-shield owner-start destination changed during revalidation', {
            field: snapshot.label, reason: 'reflection_failure_on_revalidation'
          });
      }
      if (!snapshot.present) {
        if (descriptor) {
          fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
            'Support-shield owner-start destination appeared during revalidation', {
              field: snapshot.label, reason: 'destination_added_after_preflight'
            });
        }
        return;
      }
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
          || descriptor.value !== snapshot.value
          || (descriptor.writable === true) !== snapshot.writable
          || (descriptor.enumerable === true) !== snapshot.enumerable
          || (descriptor.configurable === true) !== snapshot.configurable) {
        fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
          'Support-shield owner-start destination changed during revalidation', {
            field: snapshot.label, reason: 'destination_changed_after_preflight'
          });
      }
      if (snapshot.requireWritable && descriptor.writable !== true) {
        fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
          'Support-shield owner-start destination became non-writable during revalidation', {
            field: snapshot.label, reason: 'not_writable_after_revalidation'
          });
      }
    }

    // Descriptor traps may re-enter and mutate an earlier nested operand
    // after its descriptor was visited. Sweep in both orders, then confirm
    // once more so a later lookup cannot invalidate an already-checked field.
    const reverseSnapshots = snapshots.slice().reverse();
    for (const order of [snapshots, reverseSnapshots, snapshots]) {
      for (const snapshot of order) verifyDescriptorSnapshot(snapshot);
    }

    return expiryPlan;
  }

  function prepareActorTurn(roster, actorId, context = {}) {
    if (!Array.isArray(roster)) throw new TypeError('native turn preparation requires a roster array');
    const ids = roster.map(unit => String(unit?.id));
    if (ids.some(id => id === 'undefined') || new Set(ids).size !== roster.length) {
      fail('NATIVE_TURN_ROSTER_INVALID', 'native turn preparation requires unique combatant IDs');
    }
    const actor = byId(roster, actorId);
    const actorState = validateActorState(actor, actorId);
    const stunTurnsBefore = actorState.stunTurns;
    if (actorState.dotOwnerStartTicksApplied === true) {
      fail('NATIVE_TURN_DOT_OWNER_START_ALREADY_APPLIED',
        `actor ${actorId} already consumed owner-start DOT phase; finalize the current turn before preparing it again`,
        { actorId: String(actorId) });
    }
    if (!actor.alive) return { skip: true, afterState: roster, events: [], skipReason: 'actor_not_alive' };
    // A positive Stun clock is consumed only after owner-start DoTs. Prove its
    // destination is writable now, before those effects can mutate HP/counters.
    if (stunTurnsBefore > 0 && !actorState.stunTurnsWritable) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID',
        'Native turn status counter must be an own nonnegative integer data property',
        { field: 'stunTurns', reason: 'not_writable' });
    }
    const runeboundLayerAtStart = effects.validateRuneboundSlashLayerState(actor, { allowAbsent: false });
    if (runeboundLayerAtStart && runeboundLayerAtStart.remaining > 0) {
      fail('NATIVE_TURN_RUNEBOUND_SLASH_RESIDUAL_EXPIRY_UNRESOLVED',
        'Runebound Slash shield residual reached the recipient owner-turn start; capture evidence does not establish a universal expiry phase', {
          actorId: String(actor.id), remaining: runeboundLayerAtStart.remaining,
          expiryClock: runeboundLayerAtStart.expiryClock
        });
    }
    const radiantGuardAtStart = effects.validateRadiantGuardShieldLayerState(actor, { allowAbsent: false });
    const supportBundleAtStart = effects.validateRadiantGuardSacredOathBundleState(actor, { allowAbsent: false });
    if (supportBundleAtStart && supportBundleAtStart.remaining > 0) {
      // Research.278: three exact composite grant timelines show a positive
      // balance after the last pre-boundary incoming attack, followed by the
      // recipient's next owner-turn marker and a Poison/Bleed status record
      // with shield_before=0 and shield_after=0:
      //   4975716 / 43: grant 1,649,953; log 47 leaves 1,641,531;
      //     owner marker 49; Poison tick 50 is 0 -> 0.
      //   4975926 / 225: grant 2,427,507; log 288 leaves 2,404,567;
      //     owner marker 290; Bleed tick 291 is 0 -> 0.
      //   4976014 / 78: grant 3,514,423; log 83 leaves 3,489,544;
      //     owner marker 84; Poison tick 85 is 0 -> 0.
      // The opaque composite is expired below before target-owned DOTs.
      // This does not establish any component allocation or standalone
      // Sacred Oath phase, and does not generalize to Burn/Frostfire/Stun.
      const compositePoisonPending = Number(actor.poisonTurns || 0) > 0;
      const compositeBleedStatePresent = Number(actor.bleedStacks || 0) > 0 || Number(actor.bleedTurns || 0) > 0;
      const compositeBleedPending = Number(actor.bleedStacks || 0) > 0 && Number(actor.bleedTurns || 0) > 0;
      const pendingCompositeBoundaryPhases = [
        ...(compositePoisonPending && compositeBleedStatePresent ? ['poison_bleed_cooccurrence'] : []),
        ...(compositeBleedStatePresent && !compositeBleedPending ? ['invalid_bleed_state'] : []),
        ...(actor.burnTurns > 0 || actor.burnActionPending === true ? ['burn'] : []),
        ...(stunTurnsBefore > 0 ? ['stun'] : []),
        ...(actor.frostfireEffects || []).some(effect => effect && effect.remainingDamage > 0 && effect.turnsRemaining > 0) ? ['frostfire'] : [],
        ...(actor.meteorQueue || []).length > 0 ? ['meteor'] : [],
        ...(actor.blackSkyRainQueue || []).some(effect => effect && effect.turnsRemaining > 0) ? ['black_sky_rain'] : [],
        ...(actor.chaosMarks >= 9 ? ['chaos_eruption'] : []),
        ...(actor.chaosRecoveryTurns > 0 ? ['chaos_recovery'] : []),
        ...(actor.witchHuntEnabled === true ? ['witch_hunt'] : []),
        ...(actor.reviveShieldAmount > 0 || actor.reviveShieldTurns > 0 ? ['revive_shield'] : [])
      ];
      if (pendingCompositeBoundaryPhases.length) {
        fail('NATIVE_TURN_SUPPORT_SHIELD_BUNDLE_OWNER_START_PHASE_UNRESOLVED',
          'Radiant Guard/Sacred Oath composite expiry is integrated at a clean recipient owner-turn boundary only; overlapping owner-start phases remain unsupported', {
            actorId: String(actor.id), remaining: supportBundleAtStart.remaining,
            pendingPhases: pendingCompositeBoundaryPhases
          });
      }
    }
    const sacredOathAtStart = effects.validateSacredOathShieldLayerState(actor, { allowAbsent: false });
    if (sacredOathAtStart && sacredOathAtStart.remaining > 0) {
      const sacredOathPoisonPending = Number(actor.poisonTurns || 0) > 0;
      const sacredOathBleedStatePresent = Number(actor.bleedStacks || 0) > 0 || Number(actor.bleedTurns || 0) > 0;
      const sacredOathBleedPending = Number(actor.bleedStacks || 0) > 0 && Number(actor.bleedTurns || 0) > 0;
      const sacredOathFrostfireEffects = actor.frostfireEffects || [];
      const sacredOathFrostfirePendingCount = sacredOathFrostfireEffects.filter(effect =>
        effect && effect.remainingDamage > 0).length;
      const sacredOathActiveFrostfireCount = sacredOathFrostfireEffects.filter(effect =>
        effect && effect.remainingDamage > 0 && effect.turnsRemaining > 0).length;
      const ownerStartDamagePending = sacredOathPoisonPending || sacredOathBleedStatePresent || actor.burnTurns > 0
        || actor.burnActionPending === true || sacredOathFrostfirePendingCount > 0
        || (actor.meteorQueue || []).length > 0 || (actor.blackSkyRainQueue || []).length > 0
        || actor.chaosMarks > 0 || actor.chaosRecoveryTurns > 0;
      // R279/R280 support exactly one Poison or Bleed category. R281 adds a
      // separate Frostfire-only boundary tier; never combine these categories.
      const hasSupportedSacredOathDot = (sacredOathPoisonPending && !sacredOathBleedStatePresent)
        || (sacredOathBleedPending && !sacredOathPoisonPending);
      const hasSupportedSacredOathFrostfireOnly = sacredOathFrostfirePendingCount === 1
        && sacredOathActiveFrostfireCount === 1
        && !sacredOathPoisonPending && !sacredOathBleedStatePresent;
      const hasSupportedSacredOathOwnerStartPhase = hasSupportedSacredOathDot || hasSupportedSacredOathFrostfireOnly;
      const unsupportedSacredOathOwnerStartPhases = [
        ...(sacredOathPoisonPending && sacredOathBleedStatePresent ? ['poison_bleed_cooccurrence'] : []),
        ...(sacredOathBleedStatePresent && !sacredOathBleedPending ? ['invalid_bleed_state'] : []),
        ...(actor.burnTurns > 0 || actor.burnActionPending === true ? ['burn'] : []),
        ...(sacredOathFrostfirePendingCount > 0 && !hasSupportedSacredOathFrostfireOnly ? ['frostfire'] : []),
        ...(stunTurnsBefore > 0 ? ['stun'] : []),
        ...((actor.meteorQueue || []).length > 0 ? ['meteor'] : []),
        ...((actor.blackSkyRainQueue || []).length > 0 ? ['black_sky_rain'] : []),
        ...(actor.chaosMarks > 0 ? ['chaos_eruption'] : []),
        ...(actor.chaosRecoveryTurns > 0 ? ['chaos_recovery'] : []),
        ...(actor.witchHuntEnabled === true ? ['witch_hunt'] : []),
        ...(Number(actor.reviveShieldAmount || 0) > 0 || Number(actor.reviveShieldTurns || 0) > 0 ? ['revive_shield'] : [])
      ];
      // Research.279: 52 strict isolated self-Sacred-Oath timelines support
      // expiry before a single immediately following Poison/Bleed tick.
      // Research.281 adds 3,748 independent boundary-to-first-action cases;
      // 241 contain one Frostfire tick at marker+1, each with blocked=0,
      // no intervening candidate-target hit/regrant, and a first own attack
      // at shield 0->0. The source audit does not expose event-time aggregate
      // shield fields or the client's internal microphase. In this runtime,
      // however, Frostfire uses shield-aware applyDamage, so a surviving
      // isolated Sacred Oath residual would have blocked part of its tick.
      // The expiry helper also requires the Sacred Oath layer to equal the
      // entire aggregate shield, rejecting any tracked or generic overlap.
      // Therefore allow the exact isolated one-Frostfire-only path and expire
      // Sacred Oath before the existing Frostfire tick, just as for Poison /
      // Bleed. No multiple Frostfire, mixed DOT, Burn, Stun, queued phase,
      // Witch Hunt, Revive, or mixed shield-source generalization is made.
      if (unsupportedSacredOathOwnerStartPhases.length
          || (ownerStartDamagePending && !hasSupportedSacredOathOwnerStartPhase)) {
        fail('NATIVE_TURN_SACRED_OATH_EXPIRY_PHASE_UNRESOLVED',
          'Sacred Oath expiry is supported only for an isolated single Poison/Bleed tick or a single Frostfire-only owner start; other overlapping phases remain unresolved', {
            actorId: String(actor.id), remaining: sacredOathAtStart.remaining,
            pendingOwnerStartPhases: unsupportedSacredOathOwnerStartPhases.length
              ? unsupportedSacredOathOwnerStartPhases : ['unsupported_owner_start_damage']
          });
      }
    }
    const runicLayerAtStart = effects.validateRunicMomentumLayerState(actor, { allowAbsent: false });
    if (runicLayerAtStart && runicLayerAtStart.remaining > 0) {
      fail('NATIVE_TURN_RUNIC_MOMENTUM_RESIDUAL_EXPIRY_UNRESOLVED',
        'Runic Momentum shield residual reached the recipient owner-turn start; capture evidence does not establish whether or when it expires', {
          actorId: String(actor.id), remaining: runicLayerAtStart.remaining,
          expiryClock: runicLayerAtStart.expiryClock
        });
    }
    const runicSkillBundleAtStart = effects.validateRunicSkillCoGrantBundleState(actor, { allowAbsent: false });
    if (runicSkillBundleAtStart && runicSkillBundleAtStart.remaining > 0) {
      fail('NATIVE_TURN_RUNIC_SKILL_COGRANT_RESIDUAL_EXPIRY_UNRESOLVED',
        'Runic/skill co-grant shield residual reached the recipient owner-turn start; component allocation and expiry remain unresolved', {
          actorId: String(actor.id), remaining: runicSkillBundleAtStart.remaining,
          kind: runicSkillBundleAtStart.kind, expiryClock: runicSkillBundleAtStart.expiryClock
        });
    }

    // Validate every owner-start ledger before any queue or status is mutated.
    // Chaos Recovery requires explicit per-chain rates and a caller-supplied
    // current multiplier. Black Sky is permitted only on a non-overlap path:
    // capture rain-vs-DOT ordering is mixed, and competing Meteor/Chaos phases
    // have no direct co-occurrence evidence, so those combinations fail closed.
    const {
      hasChaosRecovery: hasChaosRecoveryAtStart,
      hasChaosEruption: hasChaosEruptionAtStart,
      hasWitchHunt: hasWitchHuntAtStart,
      hasBlackSkyRain: hasBlackSkyRainAtStart
    } = validateOwnerStartLedgers(actor);
    validateMeteorResolutionInput(actor, roster);
    const hasMeteorAtStart = actor.meteorQueue.length > 0;
    if (radiantGuardAtStart && radiantGuardAtStart.remaining > 0) {
      // Research.277: 55 isolated Radiant Guard timelines show a positive
      // residual before the recipient's next owner-turn marker and zero before
      // the first subsequent own attack, without a positive shield observation
      // that could explain the loss by absorption. Forty-one shield-bearing
      // post-boundary records (22 status, 19 passive) show shield 0 -> 0; the
      // status subset is 12 Poison and 10 Bleed observations. This supports
      // expiry before those observed effects. Frostfire has no equivalent
      // lifecycle trace and remains explicitly blocked below.
      const rgPoisonPending = Number(actor.poisonTurns || 0) > 0;
      const rgBleedStatePresent = Number(actor.bleedStacks || 0) > 0 || Number(actor.bleedTurns || 0) > 0;
      const rgBleedPending = Number(actor.bleedStacks || 0) > 0 && Number(actor.bleedTurns || 0) > 0;
      const unsupportedRadiantGuardPhases = [
        ...(rgPoisonPending && rgBleedStatePresent ? ['poison_bleed_cooccurrence'] : []),
        ...(rgBleedStatePresent && !rgBleedPending ? ['invalid_bleed_state'] : []),
        ...(actor.frostfireEffects.some(effect => effect && effect.remainingDamage > 0 && effect.turnsRemaining > 0) ? ['frostfire'] : []),
        ...(actor.burnTurns > 0 || actor.burnActionPending === true ? ['burn'] : []),
        ...(stunTurnsBefore > 0 ? ['stun'] : []),
        ...(hasMeteorAtStart ? ['meteor'] : []),
        ...(hasBlackSkyRainAtStart ? ['black_sky_rain'] : []),
        ...(hasChaosEruptionAtStart ? ['chaos_eruption'] : []),
        ...(hasChaosRecoveryAtStart ? ['chaos_recovery'] : []),
        ...(hasWitchHuntAtStart ? ['witch_hunt'] : []),
        ...(Number(actor.reviveShieldAmount || 0) > 0 || Number(actor.reviveShieldTurns || 0) > 0 ? ['revive_shield'] : [])
      ];
      if (unsupportedRadiantGuardPhases.length) {
        fail('NATIVE_TURN_RADIANT_GUARD_OWNER_START_PHASE_UNRESOLVED',
          'Isolated Radiant Guard expiry is supported on clean owner starts and before observed Poison/Bleed events; Frostfire, Burn, Stun, queued, Chaos, Witch Hunt and Revive overlaps remain unsupported', {
            actorId: String(actor.id), remaining: radiantGuardAtStart.remaining,
            pendingPhases: unsupportedRadiantGuardPhases
          });
      }
    }
    const hasTargetOwnedDotAtStart = actor.poisonTurns > 0 || actor.burnTurns > 0
      || (actor.bleedStacks > 0 && actor.bleedTurns > 0)
      || actor.frostfireEffects.some(effect => effect.turnsRemaining > 0 && effect.remainingDamage > 0);
    if (hasBlackSkyRainAtStart) validateBlackSkyRainResolutionInput(actor, roster);
    const witchHuntTarget = hasWitchHuntAtStart
      ? validateWitchHuntResolutionInput(actor, roster)
      : null;

    const divineBarrierAtStart = effects.validateDivineBarrierLayerState(actor, { allowAbsent: false });
    if (divineBarrierAtStart) {
      const teammateLayerSurvivesThisTurn = divineBarrierAtStart.recipientOwnerTurnsRemaining > 1;
      const unsupportedOwnerStartPhases = [
        ...(stunTurnsBefore > 0 ? ['stun'] : []),
        ...(actor.burnTurns > 0 ? ['burn'] : []),
        ...(actor.bleedStacks > 0 && actor.bleedTurns > 0 ? ['bleed'] : []),
        ...(actor.frostfireEffects.some(effect => effect.turnsRemaining > 0 && effect.remainingDamage > 0) ? ['frostfire'] : []),
        // A remote teammate layer survives the first upcoming owner turn.
        // Opponent-directed queued effects do not touch that recipient's own
        // shield, so they can resolve during this clock-advance-only start.
        ...(!teammateLayerSurvivesThisTurn && hasMeteorAtStart ? ['meteor'] : []),
        ...(!teammateLayerSurvivesThisTurn && hasBlackSkyRainAtStart ? ['black_sky_rain'] : []),
        ...(!teammateLayerSurvivesThisTurn && hasChaosRecoveryAtStart ? ['chaos_recovery'] : []),
        ...(!teammateLayerSurvivesThisTurn && hasChaosEruptionAtStart ? ['chaos_eruption'] : []),
        ...(!teammateLayerSurvivesThisTurn && hasWitchHuntAtStart ? ['witch_hunt'] : []),
        ...(teammateLayerSurvivesThisTurn && actor.poisonTurns > 0 ? ['poison_while_shield_survives'] : [])
      ];
      if (unsupportedOwnerStartPhases.length) {
        fail('NATIVE_TURN_DIVINE_BARRIER_OWNER_START_OVERLAP_UNRESOLVED',
          'Divine Barrier owner-start clock is only integrated on the isolated/Poison-expiry path and the bounded teammate clock-advance path; self-damaging or unresolved overlaps remain unsupported', {
            actorId: String(actor.id), pendingPhases: unsupportedOwnerStartPhases,
            recipientOwnerTurnsRemaining: divineBarrierAtStart.recipientOwnerTurnsRemaining
          });
      }
    }

    if (hasWitchHuntAtStart && (stunTurnsBefore > 0 || hasMeteorAtStart || hasBlackSkyRainAtStart
        || hasChaosRecoveryAtStart || hasChaosEruptionAtStart)) {
      fail('NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED',
        'Witch Hunt is only integrated after target-owned DOTs on the non-overlap path; its Stun/Meteor/Black-Sky/Chaos ordering is not capture-established', {
          actorId: String(actor.id), pendingPhases: [
            'witchHunt', ...(stunTurnsBefore > 0 ? ['stun'] : []),
            ...(hasMeteorAtStart ? ['meteorQueue'] : []),
            ...(hasBlackSkyRainAtStart ? ['blackSkyRainQueue'] : []),
            ...(hasChaosEruptionAtStart ? ['chaosEruption'] : []),
            ...(hasChaosRecoveryAtStart ? ['chaosRecovery'] : [])
          ]
        });
    }

    if (hasBlackSkyRainAtStart && hasTargetOwnedDotAtStart) {
      fail('NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED',
        'Black Sky rain and target-owned DOTs cannot be advanced in one owner start because their relative order is mixed in the capture cohort', {
          actorId: String(actor.id), pendingPhases: ['blackSkyRainQueue', 'target_owned_dots']
        });
    }
    if (hasBlackSkyRainAtStart && (hasMeteorAtStart || hasChaosRecoveryAtStart || hasChaosEruptionAtStart)) {
      fail('NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED',
        'Black Sky rain cannot be scheduled with Meteor or Chaos owner-start phases because their relative order is not directly established', {
          actorId: String(actor.id), pendingPhases: [
            'blackSkyRainQueue',
            ...(hasMeteorAtStart ? ['meteorQueue'] : []),
            ...(hasChaosEruptionAtStart ? ['chaosEruption'] : []),
            ...(hasChaosRecoveryAtStart ? ['chaosRecovery'] : [])
          ]
        });
    }
    if (hasMeteorAtStart && (hasChaosRecoveryAtStart || hasChaosEruptionAtStart)) {
      fail('NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED',
        'Meteor Sigil cannot be scheduled with Chaos Eruption/Recovery because their relative phase order is not directly established', {
          actorId: String(actor.id), pendingPhases: [
            'meteorQueue', ...(hasChaosEruptionAtStart ? ['chaosEruption'] : []),
            ...(hasChaosRecoveryAtStart ? ['chaosRecovery'] : [])
          ]
        });
    }
    const chaosEruptionInput = hasChaosEruptionAtStart
      ? validateChaosEruptionInput(actor, roster, context, chaosEruptionInputsProvider)
      : null;

    let burnOutgoingPenaltyForAction = false;
    if (actor.burnTurns === 1 && stunTurnsBefore === 0 && actor.burnDamagePenaltyActive === true) {
      // A final Burn tick only needs an outgoing-action decision if the actor
      // survives the complete target-owned DOT sequence. Probe on a clone so
      // a lethal Frostfire/Poison/Burn/Bleed sequence does not demand an
      // irrelevant action-penalty answer or mutate the real branch twice.
      const probe = structuredClone(actor);
      effects.tickStartOfOwnerTurn(probe, { burnOutgoingPenaltyForAction: false });
      if (probe.alive === true && probe.hp > 0) {
        // The captured Burn-only final-tick cohort carries the 10% outgoing
        // penalty through this upcoming action. A cleanse toggles the separate
        // burnDamagePenaltyActive flag off, so it never reaches this branch.
        burnOutgoingPenaltyForAction = true;
        // Keep the old provider as an optional assertion hook for callers that
        // still supply it; it may confirm the captured state but cannot override it.
        if (typeof burnOutgoingPenaltyForActionProvider === 'function') {
          const declared = burnOutgoingPenaltyForActionProvider({
            roster: structuredClone(roster), actor: structuredClone(actor), context: structuredClone(context)
          });
          if (declared !== true) {
            fail('NATIVE_TURN_BURN_FINAL_TICK_STATE_CONFLICT',
              'An active, non-cleansed final Burn tick must carry its outgoing penalty through the upcoming action',
              { actorId: String(actor.id), declared });
          }
        }
      }
    }

    const chaosRecoveryHealMultipliers = validateChaosRecoveryMultiplierInputs(
      actor, roster, context, chaosRecoveryHealMultiplierProvider, {
        hasChaosRecovery: hasChaosRecoveryAtStart,
        hasChaosEruption: hasChaosEruptionAtStart,
        chaosEruptionInput
      }
    );

    const supportShieldExpiryPlan = preflightSupportShieldOwnerStartMutations(actor, {
      radiantGuard: radiantGuardAtStart,
      supportBundle: supportBundleAtStart,
      sacredOath: sacredOathAtStart,
      divineBarrier: divineBarrierAtStart
    });
    const radiantGuardExpiry = radiantGuardAtStart && radiantGuardAtStart.remaining > 0
      ? effects.expireRadiantGuardShieldAtOwnerTurnStart(actor, supportShieldExpiryPlan)
      : { expired: false, shieldRemoved: 0, shieldAfter: Number(actor.shield) || 0 };
    const radiantGuardEvents = radiantGuardExpiry.expired ? [{
      type: 'shield_expiry', phase: 'radiant_guard_shield_owner_turn_start_expiry',
      actorId: String(actor.id), applierId: radiantGuardExpiry.applierId,
      shieldRemoved: radiantGuardExpiry.shieldRemoved, shieldAfter: radiantGuardExpiry.shieldAfter,
      expiryClock: radiantGuardExpiry.expiryClock
    }] : [];
    const supportBundleExpiry = supportBundleAtStart && supportBundleAtStart.remaining > 0
      ? effects.expireRadiantGuardSacredOathBundleAtOwnerTurnStart(actor, supportShieldExpiryPlan)
      : { expired: false, shieldRemoved: 0, shieldAfter: Number(actor.shield) || 0 };
    const supportBundleEvents = supportBundleExpiry.expired ? [{
      type: 'shield_expiry', phase: 'radiant_guard_sacred_oath_bundle_owner_turn_start_expiry',
      actorId: String(actor.id), applierId: supportBundleExpiry.applierId,
      shieldRemoved: supportBundleExpiry.shieldRemoved, shieldAfter: supportBundleExpiry.shieldAfter,
      preservedLayers: supportBundleExpiry.preservedLayers,
      expiryClock: supportBundleExpiry.expiryClock
    }] : [];
    const sacredOathExpiry = sacredOathAtStart && sacredOathAtStart.remaining > 0
      ? effects.expireSacredOathAtOwnerTurnStart(actor, supportShieldExpiryPlan)
      : { expired: false, shieldRemoved: 0, shieldAfter: Number(actor.shield) || 0 };
    const sacredOathEvents = sacredOathExpiry.expired ? [{
      type: 'shield_expiry', phase: 'sacred_oath_recipient_owner_turn_start_expiry',
      actorId: String(actor.id), applierId: sacredOathExpiry.applierId,
      shieldRemoved: sacredOathExpiry.shieldRemoved, shieldAfter: sacredOathExpiry.shieldAfter,
      expiryClock: sacredOathExpiry.expiryClock
    }] : [];
    const divineBarrierExpiry = effects.expireDivineBarrierAtOwnerTurnStart(actor, supportShieldExpiryPlan);
    const divineBarrierEvents = divineBarrierExpiry.expired ? [{
      type: 'shield_expiry', phase: 'divine_barrier_owner_turn_start_expiry',
      actorId: String(actor.id), applierId: divineBarrierExpiry.applierId,
      shieldRemoved: divineBarrierExpiry.shieldRemoved, shieldAfter: divineBarrierExpiry.shieldAfter,
      expiryClock: divineBarrierExpiry.expiryClock
    }] : divineBarrierExpiry.decremented ? [{
      type: 'shield_duration_tick', phase: 'divine_barrier_recipient_turn_clock_advance',
      actorId: String(actor.id), applierId: divineBarrierExpiry.applierId,
      shieldRemoved: 0, shieldAfter: divineBarrierExpiry.shieldAfter,
      recipientOwnerTurnsRemaining: divineBarrierExpiry.recipientOwnerTurnsRemaining,
      expiryClock: divineBarrierExpiry.expiryClock
    }] : [];
    const meteorRawEvents = effects.resolveMeteorAtTurnStart(actor, roster);
    const meteorEvents = meteorRawEvents.map(event => {
      if (String(event.actorId) !== String(actor.id)
          || !roster.some(unit => String(unit.id) === String(event.targetId))) {
        fail('NATIVE_TURN_METEOR_RESOLUTION_INVARIANT',
          'Meteor resolver returned an event without a valid owner/target identity', {
            actorId: String(actor.id), targetId: event.targetId
          });
      }
      return { ...event, phase: 'meteor_delayed_explosion' };
    });
    const dotEvents = effects.tickStartOfOwnerTurn(actor, { burnOutgoingPenaltyForAction });
    const ownerStartEvents = [...radiantGuardEvents, ...supportBundleEvents, ...sacredOathEvents, ...divineBarrierEvents, ...meteorEvents, ...dotEvents];
    const phaseOrder = [
      ...(radiantGuardExpiry.expired ? ['radiant_guard_shield_owner_turn_start_expiry'] : []),
      ...(supportBundleExpiry.expired ? ['radiant_guard_sacred_oath_bundle_owner_turn_start_expiry'] : []),
      ...(sacredOathExpiry.expired ? ['sacred_oath_recipient_owner_turn_start_expiry'] : []),
      ...(divineBarrierExpiry.expired ? ['divine_barrier_owner_turn_start_expiry'] : []),
      ...(divineBarrierExpiry.decremented ? ['divine_barrier_recipient_turn_clock_advance'] : []),
      ...(hasMeteorAtStart ? ['meteor_delayed_explosion'] : []),
      'target_owned_dots'
    ];
    if (actor.alive !== true || !(actor.hp > 0)) {
      return {
        skip: true, afterState: roster, events: ownerStartEvents,
        skipReason: 'killed_by_owner_turn_dot', ownerTurnFinalized: false,
        statusPhaseOrder: phaseOrder
      };
    }

    let witchHuntEvents = [];
    if (hasWitchHuntAtStart) {
      const resourceGain = advancedResource.applyInquisitorZealOwnerTurnGain(actor);
      ownerStartEvents.push({
        type: 'advanced_resource', phase: 'advanced_resource_owner_turn_gain',
        actorId: String(actor.id), resource: resourceGain.resource,
        before: resourceGain.before, after: resourceGain.after, max: resourceGain.max,
        requestedGain: resourceGain.requestedGain, appliedGain: resourceGain.appliedGain,
        overflow: resourceGain.overflow, consumedBeforeGain: resourceGain.consumedBeforeGain
      });
      phaseOrder.push('advanced_resource_owner_turn_gain');
      const result = effects.witchHuntOwnerTurn(actor, [witchHuntTarget]);
      const mark = result.marks[0];
      if (!mark || String(mark.targetId) !== String(witchHuntTarget.id)
          || mark.marks !== witchHuntTarget.witchMarks || typeof mark.triggered !== 'boolean') {
        fail('NATIVE_TURN_WITCH_HUNT_RESOLUTION_INVARIANT',
          'Witch Hunt mark resolver returned an incomplete or inconsistent target mark record', {
            actorId: String(actor.id), targetId: String(witchHuntTarget.id), result
          });
      }
      ownerStartEvents.push({
        type: 'witch_mark_tick', phase: 'witch_hunt_mark_tick', actorId: String(actor.id),
        targetId: String(witchHuntTarget.id), marksBefore: mark.marksBefore,
        marksAfter: mark.marks, triggered: mark.triggered
      });
      phaseOrder.push('witch_hunt_mark_tick');
      witchHuntEvents = result.events.map(event => ({
        ...event, actorId: String(actor.id), targetId: String(witchHuntTarget.id), phase: 'witch_hunt'
      }));
      if (witchHuntEvents.length) {
        ownerStartEvents.push(...witchHuntEvents);
        phaseOrder.push('witch_hunt');
      }
    }

    let blackSkyRainEvents = [];
    if (hasBlackSkyRainAtStart) {
      // This restricted path has already rejected overlapping target-owned
      // DOTs and Meteor/Chaos phases. It remains before stun, matching every
      // observed queued-rain/stun co-occurrence in the audited cohort.
      blackSkyRainEvents = effects.tickBlackSkyRainWhenDue(actor, roster).map(event => {
        if (String(event.actorId) !== String(actor.id)
            || !roster.some(unit => String(unit.id) === String(event.targetId))) {
          fail('NATIVE_TURN_BLACK_SKY_RESOLUTION_INVARIANT',
            'Black Sky rain resolver returned an event without a valid owner/target identity', {
              actorId: String(actor.id), targetId: event.targetId
            });
        }
        return { ...event, phase: 'black_sky_rain_tick' };
      });
      ownerStartEvents.push(...blackSkyRainEvents);
      if (blackSkyRainEvents.length) phaseOrder.push('black_sky_rain_tick');
    }

    let chaosEruptionEvents = [];
    if (hasChaosEruptionAtStart) {
      const liveEnemies = chaosEruptionInput.enemies.filter(target => target.alive);
      const result = effects.resolveChaosEruption(actor, chaosEruptionInput.enemies,
        chaosEruptionInput.slashBase, chaosEruptionInput.turnBonus,
        { evasionRolls: chaosEruptionInput.evasionRolls });
      if (!result || result.fired !== true || !Array.isArray(result.events)
          || result.events.length !== liveEnemies.length) {
        fail('NATIVE_TURN_CHAOS_ERUPTION_RESOLUTION_INVARIANT',
          'Chaos Eruption did not return one event per live enemy after successful preflight', {
            expectedEventCount: liveEnemies.length,
            observedEventCount: Array.isArray(result?.events) ? result.events.length : null,
            resolutionFired: result?.fired === true
          });
      }
      const liveEnemyIds = new Set(liveEnemies.map(target => String(target.id)));
      const seenTargetIds = new Set();
      chaosEruptionEvents = result.events.map((event, eventIndex) => {
        const targetId = typeof event?.targetId === 'string' ? event.targetId : '';
        const identityIssue = !targetId ? 'missing'
          : !liveEnemyIds.has(targetId) ? 'unbound'
            : seenTargetIds.has(targetId) ? 'duplicate' : null;
        if (identityIssue) {
          fail('NATIVE_TURN_CHAOS_ERUPTION_RESOLUTION_INVARIANT',
            'Chaos Eruption returned a missing, duplicate or unbound recipient ID', {
              eventIndex,
              expectedEventCount: liveEnemyIds.size,
              observedEventCount: result.events.length,
              identityIssue
            });
        }
        seenTargetIds.add(targetId);
        return { ...event, actorId: String(actor.id), phase: 'chaos_eruption' };
      });
      if (seenTargetIds.size !== liveEnemyIds.size) {
        fail('NATIVE_TURN_CHAOS_ERUPTION_RESOLUTION_INVARIANT',
          'Chaos Eruption did not return an outcome for every living enemy recipient', {
            expectedEventCount: liveEnemyIds.size,
            observedEventCount: seenTargetIds.size
          });
      }
      ownerStartEvents.push(...chaosEruptionEvents);
      phaseOrder.push('chaos_eruption');
    }

    let chaosRecoveryEvents = [];
    if (hasChaosRecoveryAtStart || hasChaosEruptionAtStart) {
      chaosRecoveryEvents = effects.chaosRecoveryTicks(actor, null, {
        healMultipliers: chaosRecoveryHealMultipliers
      }).map(event => {
        if (event.status === 'unknown_owner_rate' || event.status === 'unknown_owner_heal_multiplier'
            || !Number.isFinite(event.input) || !Number.isFinite(event.healed)
            || !Number.isInteger(event.chainIndex)) {
          fail('NATIVE_TURN_CHAOS_RECOVERY_RESOLUTION_INVARIANT',
            'Chaos Recovery returned an unresolved or malformed chain event after successful preflight', {
              actorId: String(actor.id), event
            });
        }
        return { ...event, actorId: String(actor.id), phase: 'chaos_recovery_tick' };
      });
      ownerStartEvents.push(...chaosRecoveryEvents);
      if (chaosRecoveryEvents.length) phaseOrder.push('chaos_recovery_tick');
    }

    // Research.63: in the independently audited parts 19–20 cohort, all observed
    // target-owned DOT rows precede an owner-matched stun_skip. Lethal DOTs
    // return above without consuming Stun; otherwise consume one Stun charge
    // only after the full Frostfire -> Poison -> Burn -> Bleed sequence.
    const stunBefore = stunTurnsBefore;
    const stun = stunTurnsBefore > 0
      ? { skipped: true, remaining: stunTurnsBefore - 1 }
      : { skipped: false, remaining: 0 };
    if (stun.skipped) {
      // The positive destination was preflighted before owner-start effects.
      // Consume the exact captured value without a post-DOT [[Get]]/descriptor reread.
      actor.stunTurns = stun.remaining;
      const ownerTurnEnd = effects.advanceOwnerTurn(actor);
      return {
        skip: true,
        afterState: roster,
        events: [...ownerStartEvents, {
          type: 'stun_skip', actorId: String(actor.id),
          turnsLeftBeforeConsumption: stunBefore,
          turnsLeftAfterConsumption: stun.remaining
        }],
        skipReason: 'stunned',
        ownerTurnFinalized: true,
        ownerTurnEnd,
        statusPhaseOrder: [...phaseOrder, 'stun_skip', 'owner_turn_end']
      };
    }

    return {
      skip: false, afterState: roster, events: ownerStartEvents,
      skipReason: null, ownerTurnFinalized: false,
      ownerTurnEndRequired: true,
      statusPhaseOrder: [...phaseOrder, 'action', 'owner_turn_end']
    };
  }

  function finalizeActorTurn(roster, actorId) {
    if (!Array.isArray(roster)) throw new TypeError('finalizeActorTurn requires a roster array');
    const actor = byId(roster, actorId);
    const actorState = validateActorState(actor, actorId);
    if (actorState.dotOwnerStartTicksApplied !== true) {
      fail('NATIVE_TURN_DOT_OWNER_START_NOT_APPLIED',
        `actor ${actorId} cannot finalize an owner turn before its owner-start phase`,
        { actorId: String(actorId) });
    }
    // A lethal resolved action still consumed the owner's turn; clocks that
    // are defined by owner turns must not be skipped merely because HP hit 0.
    const ownerTurnEnd = effects.advanceOwnerTurn(actor);
    return { afterState: roster, actorId: String(actor.id), ownerTurnEnd, finalized: true };
  }

  return { prepareActorTurn, finalizeActorTurn };
}

module.exports = { createNativeTurnLifecycle };

