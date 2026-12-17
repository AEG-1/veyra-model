
'use strict';

const SCHEMA = 'veyra.current_viewer_r244_target_provider.r423.v1';

const { sha256Hex } = __require('src/core/sha256.js');
const { skillBook } = __require('src/core/skill_rules.js');
const gameClientState = __require('runtime/adapters/game_client_state_adapter.js');

const REVIVE_RECIPIENT_PROJECTION_SCHEMA = 'veyra.current_viewer_r244_revive_recipient_projection.r423.v2';

// Read provenance only through the R244 normalizer's private WeakMap
// sidecar. Descriptors on an adapter-provided object cannot authenticate a
// source type, even when a Proxy fabricates a plausible own data descriptor.
function responseSourceFieldStateOf(readNormalizedSourceFieldState, normalizedUnit, field) {
  if (typeof readNormalizedSourceFieldState !== 'function') return 'uninspectable';
  try {
    const state = readNormalizedSourceFieldState(normalizedUnit, field);
    return typeof state === 'string' && state.length ? state : 'uninspectable';
  } catch (_) {
    return 'uninspectable';
  }
}

function createReviveRecipientStateProjection({
  responseRoster, readNormalizedSourceFieldState, identity, side, skillName
}) {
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
  const targetDomain = responseRoster.filter(unit => String(unit.side) === targetSide);
  const recipients = targetDomain.map(unit => {
    const battleKey = String(unit.key ?? '');
    if (!battleKey) {
      throw Object.assign(new Error('R423 Revive projection cannot bind a same-side response row to its battle key'), {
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
      hpSourceState: responseSourceFieldStateOf(readNormalizedSourceFieldState, unit, 'hp'),
      aliveSourceState: responseSourceFieldStateOf(readNormalizedSourceFieldState, unit, 'alive'),
      maxHpSourceState: responseSourceFieldStateOf(readNormalizedSourceFieldState, unit, 'hp_max'),
      shieldSourceState: responseSourceFieldStateOf(readNormalizedSourceFieldState, unit, 'shield'),
      reviveShieldAmountSourceState: responseSourceFieldStateOf(
        readNormalizedSourceFieldState, unit, 'reviveShieldAmount'),
      reviveShieldTurnsSourceState: responseSourceFieldStateOf(
        readNormalizedSourceFieldState, unit, 'reviveShieldTurns'),
      targetSide,
      targetSideSourcePath,
      sameSideAsActor: true
    };
  }).sort((a, b) => a.targetKey.localeCompare(b.targetKey));

  const allowedStates = {
    hpSourceState: new Set(['number_zero', 'number_positive']),
    aliveSourceState: new Set(['boolean_true', 'boolean_false', 'number_zero', 'number_one']),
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
    // Prior Revive protection is relevant only for a currently defeated
    // same-side candidate. Living allies are not Revive recipients and do not
    // block an otherwise complete target set when their optional prior fields
    // are absent.
    const defeated = ['boolean_false', 'number_zero'].includes(recipient.aliveSourceState)
      && recipient.hpSourceState === 'number_zero';
    if (defeated) {
      for (const field of ['reviveShieldAmountSourceState', 'reviveShieldTurnsSourceState']) {
        if (!['number_zero', 'number_positive'].includes(recipient[field])) {
          unresolvedFields.push(recipient.targetKey + ':' + field + '=' + recipient[field]);
        }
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
    evidence: 'same-response R244 source member types for the complete actor-side roster, including explicit Revive shield amount and recipient-owner-turn clock on every defeated candidate; identity and recipient keys are context-bound digests; no raw IDs or combat values; not server action permission'
  };
}

function createCurrentViewerR244TargetProviderR423({
  normalizeGameClientBattleState,
  readNormalizedSourceFieldState,
  resolveCurrentViewerSkillDescriptorBinding
} = {}) {
  if (typeof normalizeGameClientBattleState !== 'function') {
    throw new TypeError('normalizeGameClientBattleState is required');
  }
  if (typeof readNormalizedSourceFieldState !== 'function') {
    throw new TypeError('readNormalizedSourceFieldState is required');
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
    const normalizedSnapshot = context.gameClientNormalizedState;
    let normalized;
    let inventorySkillRows;
    if (normalizedSnapshot) {
      const viewerBinding = gameClientState.readNormalizedR244CurrentViewerBinding(normalizedSnapshot);
      const inventoryObservation = gameClientState.readNormalizedR244SkillInventoryObservation(normalizedSnapshot);
      if (!viewerBinding || viewerBinding.currentViewerTurnVerified !== true
          || !inventoryObservation || !Object.isFrozen(inventoryObservation)
          || !Object.isFrozen(inventoryObservation.skills)
          || inventoryObservation.source !== 'r244_normalized_me_skills'
          || inventoryObservation.sourcePath !== 'me.skills'
          || inventoryObservation.matchId !== normalizedSnapshot.match?.matchId
          || inventoryObservation.turnNo !== normalizedSnapshot.match?.turnNo
          || inventoryObservation.lastLogId !== normalizedSnapshot.stream?.lastLogId
          || inventoryObservation.actorUnitKey !== normalizedSnapshot.turn?.key
          || inventoryObservation.actorSide !== normalizedSnapshot.turn?.side
          || inventoryObservation.pageUserId !== normalizedSnapshot.me?.userId) {
        throw Object.assign(new Error('R423 requires the normalizer-issued pre-callback R244 state and inventory capabilities'), {
          code: 'R423_TARGET_R244_SNAPSHOT_MISSING'
        });
      }
      normalized = normalizedSnapshot;
      inventorySkillRows = inventoryObservation.skills;
    } else {
      // Compatibility for direct/offline callers. The maintained transport
      // supplies the exact normalizer-issued pre-callback state instead.
      normalized = normalizeGameClientBattleState(context.gameClientState, {
        myBattleSide: side,
        pageUserId: context.gameClientPageUserId,
        allyLayout: context.gameClientAllyLayout,
        enemyLayout: context.gameClientEnemyLayout,
        isSoloBattle: context.gameClientIsSoloBattle
      });
      inventorySkillRows = normalized.me.skills;
    }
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
    const liveSkills = inventorySkillRows.filter(row => row.name === skill.name);
    if (liveSkills.length !== 1 || String(liveSkills[0].id) !== String(descriptor.id)
        || String(liveSkills[0].targetType ?? '') !== String(descriptor.targetType ?? '')) {
      throw Object.assign(new Error(`R423 descriptor identity is not unique/current for ${skill.name}`), {
        code: 'R423_TARGET_DESCRIPTOR_IDENTITY_MISMATCH'
      });
    }

    // The earlier descriptor binding can run caller-owned Proxy traps. Do not
    // consume the page Array iterator after that point.
    const responseRoster = [];
    for (let allyIndex = 0; allyIndex < normalized.teams.ally.length; allyIndex += 1) {
      responseRoster[responseRoster.length] = normalized.teams.ally[allyIndex];
    }
    for (let enemyIndex = 0; enemyIndex < normalized.teams.enemy.length; enemyIndex += 1) {
      responseRoster[responseRoster.length] = normalized.teams.enemy[enemyIndex];
    }
    const liveByKey = new Map();
    for (let responseIndex = 0; responseIndex < responseRoster.length; responseIndex += 1) {
      const unit = responseRoster[responseIndex];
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
    // The adapter roster binds Engine-local IDs to response battle keys and
    // verifies value consistency only. Source member types must come from the
    // normalized same-response R244 rows above, never from adapter metadata.
    const nativeIdByBattleKey = new Map();
    const liveByNativeId = new Map();
    const mappedBattleKeys = new Set();
    for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
      const unit = roster[rosterIndex];
      const id = String(unit?.id ?? '');
      const mappedKey = id && Object.prototype.hasOwnProperty.call(nativeIdToBattleKey, id)
        ? String(nativeIdToBattleKey[id] ?? '') : '';
      const live = mappedKey ? liveByKey.get(mappedKey) : null;
      const hpSourceState = responseSourceFieldStateOf(readNormalizedSourceFieldState, live, 'hp');
      const nativeHasHp = Object.prototype.hasOwnProperty.call(unit || {}, 'hp');
      // Numeric display projections remain comparable, but only the R244
      // response-derived source map below can establish a JSON-number type.
      const hpMatchesSource = hpSourceState === 'absent'
        ? !nativeHasHp && live?.hp === null
        : hpSourceState === 'undefined'
          ? nativeHasHp && unit.hp === undefined && live?.hp === null
          : hpSourceState === 'null'
            ? nativeHasHp && unit.hp === null && live?.hp === null
            : nativeHasHp && typeof unit.hp === 'number' && Number.isFinite(unit.hp)
              && unit.hp === live?.hp;
      if (!id || !mappedKey || nativeIdByBattleKey.has(mappedKey)
          || !live || String(unit.side) !== String(live.side)
          || unit.alive !== live.alive || !hpMatchesSource) {
        throw Object.assign(new Error('R423 native/source roster identity mapping is inconsistent'), {
          code: 'R423_TARGET_NATIVE_ROSTER_MISMATCH'
        });
      }
      nativeIdByBattleKey.set(mappedKey, id);
      liveByNativeId.set(id, live);
      mappedBattleKeys.add(mappedKey);
    }
    let allLiveKeysMapped = true;
    liveByKey.forEach((_unit, key) => {
      if (!mappedBattleKeys.has(key)) allLiveKeysMapped = false;
    });
    if (liveByNativeId.size !== liveByKey.size || mappedBattleKeys.size !== liveByKey.size
        || !allLiveKeysMapped) {
      throw Object.assign(new Error('R423 native roster does not account for every R244 combatant exactly once'), {
        code: 'R423_TARGET_NATIVE_ROSTER_INCOMPLETE'
      });
    }

    const reviveRecipientStateProjection = skill.kind === 'revive'
        && resolvedDescriptor.identity && typeof resolvedDescriptor.identity === 'object'
      ? createReviveRecipientStateProjection({
        responseRoster, readNormalizedSourceFieldState,
        identity: resolvedDescriptor.identity, side, skillName: skill.name
      })
      : null;

    const evidence = `${SCHEMA}: server-returned pvp_battle_state.php me.skills plus the complete same-response combatant roster; `
      + 'canonical Engine skill rules derive target side/life-state eligibility; browser selector layout and button-enabled flags are diagnostics only';
    const unresolved = (...inputs) => {
      const uniqueInputs = [];
      for (let inputIndex = 0; inputIndex < inputs.length; inputIndex += 1) {
        const input = inputs[inputIndex];
        let duplicate = false;
        for (let uniqueIndex = 0; uniqueIndex < uniqueInputs.length; uniqueIndex += 1) {
          if (uniqueInputs[uniqueIndex] === input) {
            duplicate = true;
            break;
          }
        }
        if (!duplicate) uniqueInputs[uniqueInputs.length] = input;
      }
      uniqueInputs.sort();
      return {
      decisionBinding: structuredClone(callbackBinding),
      status: 'unresolved',
      reasonCode: 'target_set_input_unknown',
      unresolvedInputs: uniqueInputs,
      evidence: inputs.some(input => input === 'sameSideRoster.reviveShieldAmount'
          || input === 'sameSideRoster.reviveShieldTurns')
        ? `${evidence}; prior Revive shield amount and recipient-owner-turn clock must be explicit, correctly typed same-response own-data observations on every defeated candidate; missing values remain unobserved, not zero`
        : evidence,
      // A projection that proves only HP/life/shield source types is not a
      // complete Revive candidate-coverage receipt while its separate prior
      // recipient-owner-turn clock remains unobserved.
      ...(reviveRecipientStateProjection
          && reviveRecipientStateProjection.completeness === 'incomplete'
        ? { reviveRecipientStateProjection } : {})
      };
    };

    // The current actor's me.skills inventory is server-returned. Canonical
    // skill rules define target semantics; the complete live roster—not
    // rendered browser cards—defines the candidate target IDs.
    const isSanctifiedBreach = skill.name === 'Sanctified Breach' && skill.kind === 'support';
    let expectedTargetType = null;
    if (skill.name === 'Aegis Intervention') return unresolved('aegisRecipientSet', 'targetTransport');
    if (isSanctifiedBreach) expectedTargetType = 'party';
    else if (skill.kind === 'atk') expectedTargetType = 'enemy';
    else if (skill.kind === 'heal') expectedTargetType = 'ally_alive';
    else if (skill.kind === 'revive') expectedTargetType = 'ally_dead';
    else return unresolved('nativeSkillTargetSemantics');

    const actualTargetType = liveSkills[0].targetType;
    const selfHeal = skill.kind === 'heal' && actualTargetType === 'self';
    if (actualTargetType !== expectedTargetType && !selfHeal) {
      return unresolved('nativeSkillKindToRuntimeTargetMapping', 'me.skills.target=' + String(actualTargetType));
    }

    const targetSide = skill.kind === 'atk'
      ? (String(side) === 'ally' ? 'enemy' : 'ally') : String(side);
    if (isSanctifiedBreach) {
      const sideCounts = { ally: 0, enemy: 0 };
      for (let responseIndex = 0; responseIndex < responseRoster.length; responseIndex += 1) {
        const unit = responseRoster[responseIndex];
        if (!Object.prototype.hasOwnProperty.call(sideCounts, String(unit.side))) {
          return unresolved('R443ExactFiveVFiveRosterSide');
        }
        sideCounts[String(unit.side)] += 1;
      }
      // R443 binds the party target set to the exact native 5v5 roster shape.
      // The server-returned party target descriptor is necessary but not
      // sufficient: candidate coverage also requires all five same-side rows.
      if (context.mode !== 'team' || responseRoster.length !== 10
          || sideCounts.ally !== 5 || sideCounts.enemy !== 5) {
        return unresolved('R443ExactFiveVFiveScope');
      }
    }
    // Candidate completeness requires source-typed JSON-number life state for
    // every combatant in the actual target partition. A normalized number from
    // a string/boolean wire value is display evidence, not target eligibility.
    // A self-heal only depends on the acting unit, not unrelated allies.
    const targetDomain = selfHeal
      ? [liveByKey.get(String(normalized.turn.key))].filter(Boolean)
      : responseRoster.filter(unit => String(unit.side) === targetSide);
    const incompleteTargetDomain = targetDomain.some(unit => {
      const hpSourceState = responseSourceFieldStateOf(readNormalizedSourceFieldState, unit, 'hp');
      const hpHasNumericJsonType = hpSourceState === 'number_zero' || hpSourceState === 'number_positive';
      const aliveSourceState = responseSourceFieldStateOf(readNormalizedSourceFieldState, unit, 'alive');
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

    // Candidate eligibility depends on prior amount/clock only for a
    // currently defeated recipient. The separate recipient-state diagnostic
    // retains unknown optional fields on living allies too, which withholds an
    // R489 state-coverage receipt without blocking an exhaustive empty set.
    // Aggregate shield === 0 cannot stand in for either prior Revive value.
    if (skill.kind === 'revive') {
      const unresolvedReviveState = [];
      for (let targetIndex = 0; targetIndex < targetDomain.length; targetIndex += 1) {
        const unit = targetDomain[targetIndex];
        if (unit.alive !== false || unit.hp !== 0) continue;
        const amountState = responseSourceFieldStateOf(
          readNormalizedSourceFieldState, unit, 'reviveShieldAmount');
        const turnsState = responseSourceFieldStateOf(
          readNormalizedSourceFieldState, unit, 'reviveShieldTurns');
        if (!['number_zero', 'number_positive'].includes(amountState)) {
          unresolvedReviveState[unresolvedReviveState.length] = 'sameSideRoster.reviveShieldAmount';
        }
        if (!['number_zero', 'number_positive'].includes(turnsState)) {
          unresolvedReviveState[unresolvedReviveState.length] = 'sameSideRoster.reviveShieldTurns';
        }
      }
      if (unresolvedReviveState.length) {
        return unresolved.apply(null, unresolvedReviveState);
      }
    }

    const targetIds = targetDomain
      .filter(target => skill.kind === 'atk' || skill.kind === 'heal' || isSanctifiedBreach
        ? target.alive === true && Number(target.hp) > 0
        : skill.kind === 'revive' && target.alive === false && Number(target.hp) === 0)
      .map(target => nativeIdByBattleKey.get(String(target.key)));
    if (targetIds.some(id => !id)) return unresolved('responseTargetMissingNativeIdentity');

    if (isSanctifiedBreach) {
      // The maintained R443 envelope requires the complete five-recipient
      // same-side living party set, including the current caster. A partial
      // living set is not a legal support target partition.
      if (targetIds.length !== 5) return unresolved('completeLivingPartyRecipientSet');
      const actorNativeId = nativeIdByBattleKey.get(String(normalized.turn.key));
      if (!actorNativeId || !targetIds.includes(actorNativeId)) {
        return unresolved('livingPartyCasterMembership');
      }
    }

    const eligible = new Set();
    for (let targetIndex = 0; targetIndex < targetIds.length; targetIndex += 1) {
      const id = targetIds[targetIndex];
      if (eligible.has(id)) return unresolved('duplicateRuntimeRosterTargetIds');
      eligible.add(id);
      const target = liveByNativeId.get(id);
      if (!target || String(target.side) !== targetSide) {
        return unresolved('ruleDerivedTargetOutsideRosterPartitionOrVacantSlot');
      }
      if (skill.kind === 'atk' && !(target.alive === true && Number(target.hp) > 0)) {
        return unresolved('ruleDerivedEnemyTargetLifeStateMismatch');
      }
      if ((skill.kind === 'heal' || isSanctifiedBreach)
          && !(target.alive === true && Number(target.hp) > 0)) {
        return unresolved(isSanctifiedBreach
          ? 'ruleDerivedLivingPartyRecipientLifeStateMismatch'
          : 'ruleDerivedLivingAllyTargetLifeStateMismatch');
      }
      if (skill.kind === 'revive' && !(target.alive === false && Number(target.hp) === 0)) {
        return unresolved('ruleDerivedDefeatedAllyTargetLifeStateMismatch');
      }
    }
    const targetEvidence = isSanctifiedBreach
      ? evidence + '; R443/R187: same-response me.skills target=party plus the exact 5v5 roster binds the complete five living same-side recipients including the caster; Party AP refresh/stacking remains a separate action-envelope precondition'
      : evidence;
    const exclusions = responseRoster.map(unit => {
      const id = nativeIdByBattleKey.get(String(unit.key));
      if (!id) return { unitId: 'unmapped_response_unit', reason: 'native_identity_missing', evidence: targetEvidence };
      if (eligible.has(id)) return null;
      const reason = String(unit.side) !== targetSide ? 'wrong_side'
        : selfHeal ? 'not_self_target'
          : skill.kind === 'atk' || skill.kind === 'heal' || isSanctifiedBreach ? 'not_living'
            : skill.kind === 'revive' ? 'not_defeated' : 'not_eligible_under_native_target_rule';
      return { unitId: id, reason, evidence: targetEvidence };
    }).filter(Boolean);
    return {
      complete: true,
      evidence: targetEvidence,
      decisionBinding: structuredClone(callbackBinding),
      targets: isSanctifiedBreach
        ? [{ targetCount: targetIds.length }]
        : targetIds.map(targetId => ({ targetId })),
      coverage: {
        evaluatedUnitIds: responseRoster.map(unit => nativeIdByBattleKey.get(String(unit.key))),
        eligibleUnitIds: targetIds.slice(),
        excludedUnits: exclusions
      },
      ...(reviveRecipientStateProjection ? { reviveRecipientStateProjection } : {})
    };
  };
}

module.exports = Object.freeze({ SCHEMA, createCurrentViewerR244TargetProviderR423 });
