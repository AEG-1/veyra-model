
'use strict';

const SCHEMA = 'veyra.current_viewer_r244_target_provider.r423.v1';

const { sha256Hex } = __require('src/core/sha256.js');
const { skillBook } = __require('src/core/skill_rules.js');

const REVIVE_RECIPIENT_PROJECTION_SCHEMA = 'veyra.current_viewer_r244_revive_recipient_projection.r423.v1';

// R423 consumes R244's source-field provenance from the Engine roster. The
// roster may come through a page-provided Engine-input adapter, so never use
// ordinary property lookup for this evidence: an own/inherited accessor or a
// Proxy get/has trap must not manufacture a source type or execute code.
function inheritedSourceFieldDescriptorStatus(value, field) {
  let prototype;
  try {
    prototype = Object.getPrototypeOf(value);
  } catch {
    return 'uninspectable';
  }
  const visited = new Set();
  let depth = 0;
  while (prototype !== null) {
    if (depth >= 32 || visited.has(prototype)) return 'uninspectable';
    visited.add(prototype);
    depth += 1;
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(prototype, field);
    } catch {
      return 'uninspectable';
    }
    if (descriptor) return 'inherited';
    try {
      prototype = Object.getPrototypeOf(prototype);
    } catch {
      return 'uninspectable';
    }
  }
  return 'absent';
}

function sourceFieldStateOf(unit, field) {
  if (!unit || typeof unit !== 'object') return 'uninspectable';

  let sourceMapDescriptor;
  try {
    sourceMapDescriptor = Object.getOwnPropertyDescriptor(unit, 'sourceFieldStates');
  } catch {
    return 'uninspectable';
  }
  if (!sourceMapDescriptor) {
    return inheritedSourceFieldDescriptorStatus(unit, 'sourceFieldStates') === 'absent'
      ? 'missing' : 'uninspectable';
  }
  if (!Object.prototype.hasOwnProperty.call(sourceMapDescriptor, 'value')) {
    return 'uninspectable';
  }

  const sourceFieldStates = sourceMapDescriptor.value;
  if (!sourceFieldStates || typeof sourceFieldStates !== 'object') return 'uninspectable';
  try {
    if (Array.isArray(sourceFieldStates)) return 'uninspectable';
  } catch {
    return 'uninspectable';
  }

  let fieldDescriptor;
  try {
    fieldDescriptor = Object.getOwnPropertyDescriptor(sourceFieldStates, field);
  } catch {
    return 'uninspectable';
  }
  if (!fieldDescriptor) {
    return inheritedSourceFieldDescriptorStatus(sourceFieldStates, field) === 'absent'
      ? 'missing' : 'uninspectable';
  }
  if (!Object.prototype.hasOwnProperty.call(fieldDescriptor, 'value')) return 'uninspectable';

  const value = fieldDescriptor.value;
  return typeof value === 'string' && value.length ? value : 'uninspectable';
}

function createReviveRecipientStateProjection({ roster, nativeIdToBattleKey, identity, side, skillName }) {
  const canonicalDescriptor = skillBook().skills[skillName];
  if (!canonicalDescriptor || typeof canonicalDescriptor !== 'object' || Array.isArray(canonicalDescriptor)) {
    throw Object.assign(new Error('R423 Revive projection requires the canonical skill-book descriptor'), {
      code: 'R423_REVIVE_PROJECTION_CANONICAL_DESCRIPTOR_MISSING'
    });
  }
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) {
    throw Object.assign(new Error('R423 Revive projection requires the resolved same-response descriptor identity'), {
      code: 'R423_REVIVE_PROJECTION_IDENTITY_MISSING'
    });
  }

  // Raw identity and battle keys are used only as inputs to context-bound
  // digests. The projection itself contains no account IDs or source keys.
  const identityComplete = typeof identity.matchId === 'string' && identity.matchId.trim() !== ''
    && Number.isSafeInteger(identity.lastLogId) && identity.lastLogId >= 0
    && Number.isSafeInteger(identity.turnNo) && identity.turnNo >= 0
    && typeof identity.actorBattleKey === 'string' && identity.actorBattleKey.trim() !== ''
    && typeof identity.viewerUserId === 'string' && identity.viewerUserId.trim() !== ''
    && identity.viewerSide === String(side)
    && typeof identity.pageUserId === 'string' && identity.pageUserId.trim() !== ''
    && identity.pageUserId === identity.viewerUserId
    && typeof identity.pageUserIdType === 'string' && identity.pageUserIdType.trim() !== '';
  const responseIdentitySha256 = sha256Hex({
    matchId: String(identity.matchId ?? ''),
    lastLogId: identity.lastLogId
  });
  const turnIdentitySha256 = sha256Hex({
    responseIdentitySha256,
    turnNo: identity.turnNo,
    actorBattleKey: String(identity.actorBattleKey ?? ''),
    actorSide: String(identity.viewerSide ?? '')
  });
  const actorIdentitySha256 = sha256Hex({
    turnIdentitySha256,
    viewerUserId: String(identity.viewerUserId ?? ''),
    pageUserId: String(identity.pageUserId ?? ''),
    pageUserIdType: String(identity.pageUserIdType ?? '')
  });
  const descriptorBindingSha256 = sha256Hex(canonicalDescriptor);
  const targetSide = String(side);
  const targetSideSourcePath = 'teams.' + targetSide + '.players_by_num';
  const targetDomain = roster.filter(unit => String(unit.side) === targetSide && unit.slotVacant !== true);
  const recipients = targetDomain.map(unit => {
    const nativeId = String(unit.id);
    const battleKey = Object.prototype.hasOwnProperty.call(nativeIdToBattleKey, nativeId)
      ? String(nativeIdToBattleKey[nativeId] ?? '') : '';
    if (!battleKey) {
      throw Object.assign(new Error('R423 Revive projection cannot bind a same-side roster row to its source battle key'), {
        code: 'R423_REVIVE_PROJECTION_TARGET_IDENTITY_MISSING'
      });
    }
    return {
      targetKey: sha256Hex({
        responseIdentitySha256,
        actorIdentitySha256,
        descriptorBindingSha256,
        targetSide,
        battleKey
      }),
      hpSourceState: sourceFieldStateOf(unit, 'hp'),
      aliveSourceState: sourceFieldStateOf(unit, 'alive'),
      maxHpSourceState: sourceFieldStateOf(unit, 'hp_max'),
      shieldSourceState: sourceFieldStateOf(unit, 'shield'),
      targetSide,
      targetSideSourcePath,
      sameSideAsActor: true
    };
  }).sort((a, b) => a.targetKey.localeCompare(b.targetKey));

  const allowedStates = {
    hpSourceState: new Set(['number_zero', 'number_positive']),
    aliveSourceState: new Set(['boolean_true', 'boolean_false']),
    maxHpSourceState: new Set(['number_positive']),
    shieldSourceState: new Set(['number_zero', 'number_positive'])
  };
  const unresolvedFields = [];
  for (const recipient of recipients) {
    for (const [field, allowed] of Object.entries(allowedStates)) {
      if (!allowed.has(recipient[field])) {
        unresolvedFields.push(recipient.targetKey + ':' + field + '=' + recipient[field]);
      }
    }
  }
  if (!identityComplete) unresolvedFields.push('currentViewerIdentity:unresolved');
  unresolvedFields.sort();

  return {
    schema: REVIVE_RECIPIENT_PROJECTION_SCHEMA,
    completeness: unresolvedFields.length === 0 && recipients.length > 0 ? 'complete' : 'incomplete',
    descriptorBindingSha256,
    responseIdentitySha256,
    turnIdentitySha256,
    actorIdentitySha256,
    actorSide: targetSide,
    actorSideSourcePath: 'turn.side',
    targetSide,
    targetSideSourcePath,
    targetCount: recipients.length,
    unresolvedFields,
    recipients,
    evidence: 'same-response R244 source member types for the complete non-vacant actor-side roster; identity and recipient keys are context-bound digests; no raw IDs or combat values; not server action permission'
  };
}

function createCurrentViewerR244TargetProviderR423({
  normalizeGameClientBattleState,
  resolveCurrentViewerSkillDescriptorBinding
} = {}) {
  if (typeof normalizeGameClientBattleState !== 'function') {
    throw new TypeError('normalizeGameClientBattleState is required');
  }
  if (typeof resolveCurrentViewerSkillDescriptorBinding !== 'function') {
    throw new TypeError('resolveCurrentViewerSkillDescriptorBinding is required');
  }

  return function currentViewerR244TargetProviderR423({ roster, actor, skill, context = {} } = {}) {
    if (!Array.isArray(roster) || !actor || typeof actor !== 'object' || !skill || typeof skill !== 'object') {
      throw new TypeError('R423 target provider requires roster, actor and native skill');
    }
    const callbackBinding = context.runtimeProviderCallbackBinding;
    if (!callbackBinding || callbackBinding.callbackKind !== 'targetProvider') {
      throw Object.assign(new Error('R423 target provider requires the exact engine-created callback binding'), {
        code: 'R423_TARGET_CALLBACK_BINDING_MISSING'
      });
    }
    const side = context.gameClientBattleSide;
    const normalized = normalizeGameClientBattleState(context.gameClientState, {
      myBattleSide: side,
      pageUserId: context.gameClientPageUserId,
      allyLayout: context.gameClientAllyLayout,
      enemyLayout: context.gameClientEnemyLayout,
      isSoloBattle: context.gameClientIsSoloBattle
    });
    const actorId = String(actor.id);
    const nativeIdToBattleKey = context.gameClientNativeIdToBattleKey;
    if (!nativeIdToBattleKey || typeof nativeIdToBattleKey !== 'object'
        || Array.isArray(nativeIdToBattleKey)) {
      throw Object.assign(new Error('R423 requires the Engine-created native ID to source battle-key bridge'), {
        code: 'R423_NATIVE_ID_BRIDGE_MISSING'
      });
    }
    const mappedActorBattleKey = Object.prototype.hasOwnProperty.call(nativeIdToBattleKey, actorId)
      ? String(nativeIdToBattleKey[actorId] ?? '') : '';
    if (normalized.decision.canSubmitServerRequest !== true
        || normalized.me.alive !== true
        || String(context.gameClientActorId ?? '') !== actorId
        || !mappedActorBattleKey
        || mappedActorBattleKey !== String(normalized.turn.key)
        || String(context.gameClientActorBattleKey ?? '') !== mappedActorBattleKey
        || String(actor.side) !== String(side)) {
      throw Object.assign(new Error('R423 target enumeration is bound to the exact living current account actor and mapped source battle key'), {
        code: 'R423_TARGET_DECISION_BINDING_MISMATCH'
      });
    }

    // Reuse R422's whole-descriptor integrity check. It binds match, cursor,
    // turn, actor, account, page USER_ID type and every raw me.skills field.
    const resolvedDescriptor = resolveCurrentViewerSkillDescriptorBinding(context, actorId, skill.name);
    if (!resolvedDescriptor || !resolvedDescriptor.descriptor) {
      throw Object.assign(new Error(`R423 cannot resolve the same-response descriptor for ${skill.name}`), {
        code: 'R423_TARGET_DESCRIPTOR_MISSING'
      });
    }
    const descriptor = resolvedDescriptor.descriptor;
    const liveSkills = normalized.me.skills.filter(row => row.name === skill.name);
    if (liveSkills.length !== 1 || String(liveSkills[0].id) !== String(descriptor.id)
        || String(liveSkills[0].targetType ?? '') !== String(descriptor.targetType ?? '')) {
      throw Object.assign(new Error(`R423 descriptor identity is not unique/current for ${skill.name}`), {
        code: 'R423_TARGET_DESCRIPTOR_IDENTITY_MISMATCH'
      });
    }

    const liveByKey = new Map();
    for (const unit of [...normalized.teams.ally, ...normalized.teams.enemy]) {
      if (liveByKey.has(String(unit.key))) {
        throw Object.assign(new Error('R423 source roster contains duplicate keys'), {
          code: 'R423_TARGET_CLIENT_ROSTER_DUPLICATE'
        });
      }
      liveByKey.set(String(unit.key), unit);
    }
    const nativeIds = Object.keys(nativeIdToBattleKey);
    if (nativeIds.length !== roster.length) {
      throw Object.assign(new Error('R423 native ID bridge must cover the complete Engine roster exactly once'), {
        code: 'R423_TARGET_NATIVE_ROSTER_INCOMPLETE'
      });
    }
    const rosterById = new Map();
    const mappedBattleKeys = new Set();
    for (const unit of roster) {
      const id = String(unit?.id ?? '');
      const mappedKey = id && Object.prototype.hasOwnProperty.call(nativeIdToBattleKey, id)
        ? String(nativeIdToBattleKey[id] ?? '') : '';
      const live = mappedKey ? liveByKey.get(mappedKey) : null;
      const hpSourceState = sourceFieldStateOf(unit, 'hp');
      const nativeHasHp = Object.prototype.hasOwnProperty.call(unit || {}, 'hp');
      // R244 may retain a normalized numeric projection for display when the
      // wire value is a numeric string, boolean or another coercible shape.
      // Keep that projection comparable to the same-response roster, but do
      // not let it establish a complete target domain below.
      const hpMatchesSource = hpSourceState === 'absent'
        ? !nativeHasHp && live?.hp === null
        : hpSourceState === 'undefined'
          ? nativeHasHp && unit.hp === undefined && live?.hp === null
          : hpSourceState === 'null'
            ? nativeHasHp && unit.hp === null && live?.hp === null
            : nativeHasHp && typeof unit.hp === 'number' && Number.isFinite(unit.hp)
              && unit.hp === live?.hp;
      if (!id || !mappedKey || rosterById.has(id) || mappedBattleKeys.has(mappedKey)
          || !live || String(unit.side) !== String(live.side)
          || unit.alive !== live.alive || !hpMatchesSource) {
        throw Object.assign(new Error('R423 native/source roster identity mapping is inconsistent'), {
          code: 'R423_TARGET_NATIVE_ROSTER_MISMATCH'
        });
      }
      rosterById.set(id, unit);
      mappedBattleKeys.add(mappedKey);
    }
    if (rosterById.size !== liveByKey.size || mappedBattleKeys.size !== liveByKey.size
        || [...liveByKey.keys()].some(key => !mappedBattleKeys.has(key))) {
      throw Object.assign(new Error('R423 native roster does not account for every R244 combatant exactly once'), {
        code: 'R423_TARGET_NATIVE_ROSTER_INCOMPLETE'
      });
    }

    const reviveRecipientStateProjection = skill.kind === 'revive'
        && resolvedDescriptor.identity && typeof resolvedDescriptor.identity === 'object'
      ? createReviveRecipientStateProjection({
        roster, nativeIdToBattleKey, identity: resolvedDescriptor.identity,
        side, skillName: skill.name
      })
      : null;

    const evidence = `${SCHEMA}: server-returned pvp_battle_state.php me.skills plus the complete same-response combatant roster; `
      + 'canonical Engine skill rules derive target side/life-state eligibility; browser selector layout and button-enabled flags are diagnostics only';
    const unresolved = (...inputs) => ({
      decisionBinding: structuredClone(callbackBinding),
      status: 'unresolved',
      reasonCode: 'target_set_input_unknown',
      unresolvedInputs: [...new Set(inputs)].sort(),
      evidence: inputs.includes('sameSideRoster.reviveShieldTurns')
        ? `${evidence}; R244 does not project the prior Revive recipient-owner-turn clock; absence is unobserved, not zero; regrant candidate enumeration remains unresolved`
        : evidence,
      // A projection that proves only HP/life/shield source types is not a
      // complete Revive candidate-coverage receipt while its separate prior
      // recipient-owner-turn clock remains unobserved.
      ...(reviveRecipientStateProjection
          && reviveRecipientStateProjection.completeness === 'incomplete'
        ? { reviveRecipientStateProjection } : {})
    });

    // The current actor's me.skills inventory is server-returned. Canonical
    // skill rules define target semantics; the complete live roster—not
    // rendered browser cards—defines the candidate target IDs.
    let expectedTargetType = null;
    if (skill.name === 'Aegis Intervention') return unresolved('aegisRecipientSet', 'targetTransport');
    if (skill.kind === 'atk') expectedTargetType = 'enemy';
    else if (skill.kind === 'heal') expectedTargetType = 'ally_alive';
    else if (skill.kind === 'revive') expectedTargetType = 'ally_dead';
    else return unresolved('nativeSkillTargetSemantics');

    const actualTargetType = liveSkills[0].targetType;
    const selfHeal = skill.kind === 'heal' && actualTargetType === 'self';
    if (actualTargetType !== expectedTargetType && !selfHeal) {
      return unresolved('nativeSkillKindToRuntimeTargetMapping', `me.skills.target=${String(actualTargetType)}`);
    }

    const targetSide = skill.kind === 'atk'
      ? (String(side) === 'ally' ? 'enemy' : 'ally') : String(side);
    // Candidate completeness requires source-typed JSON-number life state for
    // every combatant in the actual target partition. A normalized number from
    // a string/boolean wire value is display evidence, not target eligibility.
    // A self-heal only depends on the acting unit, not unrelated allies.
    const targetDomain = selfHeal
      ? roster.filter(unit => String(unit.id) === actorId)
      : roster.filter(unit => String(unit.side) === targetSide && unit.slotVacant !== true);
    const incompleteTargetDomain = targetDomain.some(unit => {
      const hpSourceState = sourceFieldStateOf(unit, 'hp');
      const hpHasNumericJsonType = hpSourceState === 'number_zero' || hpSourceState === 'number_positive';
      const aliveSourceState = sourceFieldStateOf(unit, 'alive');
      const aliveHasSupportedJsonType = [
        'boolean_true', 'boolean_false', 'number_zero', 'number_one'
      ].includes(aliveSourceState);
      return !hpHasNumericJsonType
        || !aliveHasSupportedJsonType
        || typeof unit.alive !== 'boolean'
        || typeof unit.hp !== 'number' || !Number.isFinite(unit.hp) || unit.hp < 0
        || unit.alive !== (unit.hp > 0);
    });
    if (incompleteTargetDomain) return unresolved('targetSideLifeState');

    // Revive regrant safety also depends on the prior recipient-owner-turn
    // shield clock. The accepted R244 response projection does not expose it;
    // aggregate shield === 0 cannot establish that the clock is zero.
    if (skill.kind === 'revive') {
      return unresolved('sameSideRoster.reviveShieldTurns');
    }

    const targetIds = selfHeal ? [actorId] : roster
      .filter(target => String(target.side) === targetSide
        && target.slotVacant !== true
        && (skill.kind === 'atk' || skill.kind === 'heal'
          ? target.alive === true && Number(target.hp) > 0
          : skill.kind === 'revive' && target.alive === false && Number(target.hp) === 0))
      .map(target => String(target.id));

    for (const id of targetIds) {
      const target = rosterById.get(id);
      if (!target || target.slotVacant === true || String(target.side) !== targetSide) {
        return unresolved('ruleDerivedTargetOutsideRosterPartitionOrVacantSlot');
      }
      if (skill.kind === 'atk' && !(target.alive === true && Number(target.hp) > 0)) {
        return unresolved('ruleDerivedEnemyTargetLifeStateMismatch');
      }
      if (skill.kind === 'heal' && !(target.alive === true && Number(target.hp) > 0)) {
        return unresolved('ruleDerivedLivingAllyTargetLifeStateMismatch');
      }
      if (skill.kind === 'revive' && !(target.alive === false && Number(target.hp) === 0)) {
        return unresolved('ruleDerivedDefeatedAllyTargetLifeStateMismatch');
      }
    }
    if (new Set(targetIds).size !== targetIds.length) return unresolved('duplicateRuntimeRosterTargetIds');

    const eligible = new Set(targetIds);
    const exclusions = roster.map(unit => {
      const id = String(unit.id);
      if (eligible.has(id)) return null;
      const reason = unit.slotVacant === true ? 'vacant_slot'
        : String(unit.side) !== targetSide ? 'wrong_side'
          : selfHeal ? 'not_self_target'
            : skill.kind === 'atk' || skill.kind === 'heal' ? 'not_living'
              : skill.kind === 'revive' ? 'not_defeated' : 'not_eligible_under_native_target_rule';
      return { unitId: id, reason, evidence };
    }).filter(Boolean);
    return {
      complete: true,
      evidence,
      decisionBinding: structuredClone(callbackBinding),
      targets: targetIds.map(targetId => ({ targetId })),
      coverage: {
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleUnitIds: targetIds.slice(),
        excludedUnits: exclusions
      },
      ...(reviveRecipientStateProjection ? { reviveRecipientStateProjection } : {})
    };
  };
}

module.exports = Object.freeze({ SCHEMA, createCurrentViewerR244TargetProviderR423 });
