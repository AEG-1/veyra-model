
'use strict';

// Stable R423 error metadata is part of the same-realm target-provider boundary.
// Do not route typed rejection through mutable Error.prototype setters or
// ambient constructors after a caller-owned context Proxy has run.
const R423_ERROR = Error;
const R423_DEFINE_PROPERTY = Object.defineProperty;
const R423_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;

const R423_ARRAY_IS_ARRAY = Array.isArray;
const R423_OBJECT_KEYS = Object.keys;
const R423_OBJECT_IS_FROZEN = Object.isFrozen;
const R423_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const R423_REFLECT_APPLY = Reflect.apply;
const R423_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const R423_NUMBER_IS_FINITE = Number.isFinite;
const R423_NUMBER = Number;
const R423_STRING = String;
const R423_STRING_TRIM = String.prototype.trim;
const R423_STRUCTURED_CLONE = typeof structuredClone === 'function' ? structuredClone : null;

function r423Apply(fn, receiver, args) {
  return R423_REFLECT_APPLY(fn, receiver, args);
}

function r423HasOwn(record, key) {
  return record !== null && record !== undefined
    && r423Apply(R423_HAS_OWN_PROPERTY, record, [key]);
}

function r423OwnDataValue(record, key) {
  if (record === null || record === undefined
      || (typeof record !== 'object' && typeof record !== 'function')) return undefined;
  let descriptor;
  try {
    descriptor = R423_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
  } catch (_) {
    return undefined;
  }
  return descriptor && r423HasOwn(descriptor, 'value') ? descriptor.value : undefined;
}

function r423ArrayAppend(array, value) {
  const index = array.length;
  R423_DEFINE_PROPERTY(array, R423_STRING(index), {
    value,
    enumerable: true,
    writable: true,
    configurable: true
  });
  return index + 1;
}

function r423ArrayContains(array, value) {
  for (let index = 0; index < array.length; index += 1) {
    if (array[index] === value) return true;
  }
  return false;
}

function r423ArrayCopy(array) {
  const copy = [];
  for (let index = 0; index < array.length; index += 1) {
    r423ArrayAppend(copy, array[index]);
  }
  return copy;
}

function r423UniqueSortedStrings(values) {
  const unique = [];
  for (let index = 0; index < values.length; index += 1) {
    if (!r423ArrayContains(unique, values[index])) {
      r423ArrayAppend(unique, values[index]);
    }
  }
  // Insertion sort preserves default UTF-16 lexical ordering without
  // consulting page-owned Array.prototype.sort.
  for (let index = 1; index < unique.length; index += 1) {
    const value = unique[index];
    let cursor = index - 1;
    while (cursor >= 0 && unique[cursor] > value) {
      unique[cursor + 1] = unique[cursor];
      cursor -= 1;
    }
    unique[cursor + 1] = value;
  }
  return unique;
}

function r423SortRecordsByTargetKey(records) {
  for (let index = 1; index < records.length; index += 1) {
    const value = records[index];
    let cursor = index - 1;
    while (cursor >= 0 && records[cursor].targetKey > value.targetKey) {
      records[cursor + 1] = records[cursor];
      cursor -= 1;
    }
    records[cursor + 1] = value;
  }
  return records;
}

function r423HasKey(rows, key) {
  for (let index = 0; index < rows.length; index += 1) {
    if (rows[index].key === key) return true;
  }
  return false;
}

function r423Lookup(rows, key) {
  for (let index = 0; index < rows.length; index += 1) {
    if (rows[index].key === key) return rows[index].value;
  }
  return undefined;
}

function r423Trim(value) {
  return r423Apply(R423_STRING_TRIM, R423_STRING(value), []);
}

function r423Clone(value) {
  if (!R423_STRUCTURED_CLONE) {
    throw r423Error('R423 requires structuredClone for its decision-binding snapshot',
      'R423_TARGET_DECISION_BINDING_CLONE_UNAVAILABLE');
  }
  return R423_STRUCTURED_CLONE(value);
}

function r423Error(message, code) {
  const error = new R423_ERROR(message);
  R423_DEFINE_PROPERTY(error, 'code', {
    value: code,
    enumerable: true,
    writable: true,
    configurable: true
  });
  return error;
}

const SCHEMA = 'veyra.current_viewer_r244_target_provider.r423.v1';

const { sha256Hex } = __require('src/core/sha256.js');
const { skillBook } = __require('src/core/skill_rules.js');
const gameClientState = __require('runtime/adapters/game_client_state_adapter.js');
const AegisRecipientSets = __require('src/actions/aegis_recipient_sets_shared.js');
const R423_CANONICAL_SKILL_BOOK = skillBook();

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
  const canonicalDescriptor = R423_CANONICAL_SKILL_BOOK.skills[skillName];
  if (!canonicalDescriptor || typeof canonicalDescriptor !== 'object' || R423_ARRAY_IS_ARRAY(canonicalDescriptor)) {
    throw r423Error('R423 Revive projection requires the canonical skill-book descriptor', 'R423_REVIVE_PROJECTION_CANONICAL_DESCRIPTOR_MISSING');
  }
  if (!identity || typeof identity !== 'object' || R423_ARRAY_IS_ARRAY(identity)) {
    throw r423Error('R423 Revive projection requires the resolved same-response descriptor identity', 'R423_REVIVE_PROJECTION_IDENTITY_MISSING');
  }

  // Raw identity and battle keys are used only as inputs to context-bound
  // digests. The projection itself contains no account IDs or source keys.
  const identityComplete = typeof identity.matchId === 'string' && r423Trim(identity.matchId) !== ''
    && R423_NUMBER_IS_SAFE_INTEGER(identity.lastLogId) && identity.lastLogId >= 0
    && R423_NUMBER_IS_SAFE_INTEGER(identity.turnNo) && identity.turnNo >= 0
    && typeof identity.actorBattleKey === 'string' && r423Trim(identity.actorBattleKey) !== ''
    && typeof identity.viewerUserId === 'string' && r423Trim(identity.viewerUserId) !== ''
    && identity.viewerSide === R423_STRING(side)
    && typeof identity.pageUserId === 'string' && r423Trim(identity.pageUserId) !== ''
    && identity.pageUserId === identity.viewerUserId
    && typeof identity.pageUserIdType === 'string' && r423Trim(identity.pageUserIdType) !== '';
  const responseIdentitySha256 = sha256Hex({
    matchId: R423_STRING(identity.matchId ?? ''),
    lastLogId: identity.lastLogId
  });
  const turnIdentitySha256 = sha256Hex({
    responseIdentitySha256,
    turnNo: identity.turnNo,
    actorBattleKey: R423_STRING(identity.actorBattleKey ?? ''),
    actorSide: R423_STRING(identity.viewerSide ?? '')
  });
  const actorIdentitySha256 = sha256Hex({
    turnIdentitySha256,
    viewerUserId: R423_STRING(identity.viewerUserId ?? ''),
    pageUserId: R423_STRING(identity.pageUserId ?? ''),
    pageUserIdType: R423_STRING(identity.pageUserIdType ?? '')
  });
  const descriptorBindingSha256 = sha256Hex(canonicalDescriptor);
  const targetSide = R423_STRING(side);
  const targetSideSourcePath = 'teams.' + targetSide + '.players_by_num';
  const targetDomain = [];
  for (let index = 0; index < responseRoster.length; index += 1) {
    const unit = responseRoster[index];
    if (R423_STRING(unit.side) === targetSide) r423ArrayAppend(targetDomain, unit);
  }
  const recipients = [];
  for (let index = 0; index < targetDomain.length; index += 1) {
    const unit = targetDomain[index];
    const battleKey = R423_STRING(unit.key ?? '');
    if (!battleKey) {
      throw r423Error('R423 Revive projection cannot bind a same-side response row to its battle key', 'R423_REVIVE_PROJECTION_TARGET_IDENTITY_MISSING');
    }
    r423ArrayAppend(recipients, {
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
    });
  }
  r423SortRecordsByTargetKey(recipients);

  const allowedStates = [
    { field: 'hpSourceState', allowed: ['number_zero', 'number_positive'] },
    { field: 'aliveSourceState', allowed: ['boolean_true', 'boolean_false', 'number_zero', 'number_one'] },
    { field: 'maxHpSourceState', allowed: ['number_positive'] },
    { field: 'shieldSourceState', allowed: ['number_zero', 'number_positive'] }
  ];
  const unresolvedFields = [];
  for (let recipientIndex = 0; recipientIndex < recipients.length; recipientIndex += 1) {
    const recipient = recipients[recipientIndex];
    for (let stateIndex = 0; stateIndex < allowedStates.length; stateIndex += 1) {
      const field = allowedStates[stateIndex].field;
      if (!r423ArrayContains(allowedStates[stateIndex].allowed, recipient[field])) {
        r423ArrayAppend(unresolvedFields,
          recipient.targetKey + ':' + field + '=' + recipient[field]);
      }
    }
    // Prior Revive protection is relevant only for a currently defeated
    // same-side candidate. Living allies are not Revive recipients and do not
    // block an otherwise complete target set when their optional prior fields
    // are absent.
    const defeated = (recipient.aliveSourceState === 'boolean_false'
        || recipient.aliveSourceState === 'number_zero')
      && recipient.hpSourceState === 'number_zero';
    if (defeated) {
      const priorFields = ['reviveShieldAmountSourceState', 'reviveShieldTurnsSourceState'];
      const priorAllowedStates = ['number_zero', 'number_positive'];
      for (let fieldIndex = 0; fieldIndex < priorFields.length; fieldIndex += 1) {
        const field = priorFields[fieldIndex];
        if (!r423ArrayContains(priorAllowedStates, recipient[field])) {
          r423ArrayAppend(unresolvedFields,
            recipient.targetKey + ':' + field + '=' + recipient[field]);
        }
      }
    }
  }
  if (!identityComplete) {
    r423ArrayAppend(unresolvedFields, 'currentViewerIdentity:unresolved');
  }
  const sortedUnresolvedFields = r423UniqueSortedStrings(unresolvedFields);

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
    unresolvedFields: sortedUnresolvedFields,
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
    if (!R423_ARRAY_IS_ARRAY(roster) || !actor || typeof actor !== 'object' || !skill || typeof skill !== 'object') {
      throw new TypeError('R423 target provider requires roster, actor and native skill');
    }
    const callbackBinding = context.runtimeProviderCallbackBinding;
    if (!callbackBinding || callbackBinding.callbackKind !== 'targetProvider') {
      throw r423Error('R423 target provider requires the exact engine-created callback binding', 'R423_TARGET_CALLBACK_BINDING_MISSING');
    }
    const side = context.gameClientBattleSide;
    const normalizedSnapshot = context.gameClientNormalizedState;
    let normalized;
    let inventorySkillRows;
    if (normalizedSnapshot) {
      const viewerBinding = gameClientState.readNormalizedR244CurrentViewerBinding(normalizedSnapshot);
      const inventoryObservation = gameClientState.readNormalizedR244SkillInventoryObservation(normalizedSnapshot);
      if (!viewerBinding || viewerBinding.currentViewerTurnVerified !== true
          || !inventoryObservation || !R423_OBJECT_IS_FROZEN(inventoryObservation)
          || !R423_OBJECT_IS_FROZEN(inventoryObservation.skills)
          || inventoryObservation.source !== 'r244_normalized_me_skills'
          || inventoryObservation.sourcePath !== 'me.skills'
          || inventoryObservation.matchId !== normalizedSnapshot.match?.matchId
          || inventoryObservation.turnNo !== normalizedSnapshot.match?.turnNo
          || inventoryObservation.lastLogId !== normalizedSnapshot.stream?.lastLogId
          || inventoryObservation.actorUnitKey !== normalizedSnapshot.turn?.key
          || inventoryObservation.actorSide !== normalizedSnapshot.turn?.side
          || inventoryObservation.pageUserId !== normalizedSnapshot.me?.userId) {
        throw r423Error('R423 requires the normalizer-issued pre-callback R244 state and inventory capabilities', 'R423_TARGET_R244_SNAPSHOT_MISSING');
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
    const actorId = R423_STRING(actor.id);
    const nativeIdToBattleKey = context.gameClientNativeIdToBattleKey;
    if (!nativeIdToBattleKey || typeof nativeIdToBattleKey !== 'object'
        || R423_ARRAY_IS_ARRAY(nativeIdToBattleKey)) {
      throw r423Error('R423 requires the Engine-created native ID to source battle-key bridge', 'R423_NATIVE_ID_BRIDGE_MISSING');
    }
    const mappedActorBattleKey = r423HasOwn(nativeIdToBattleKey, actorId)
      ? R423_STRING(nativeIdToBattleKey[actorId] ?? '') : '';
    if (normalized.decision.canSubmitServerRequest !== true
        || normalized.me.alive !== true
        || R423_STRING(context.gameClientActorId ?? '') !== actorId
        || !mappedActorBattleKey
        || mappedActorBattleKey !== R423_STRING(normalized.turn.key)
        || R423_STRING(context.gameClientActorBattleKey ?? '') !== mappedActorBattleKey
        || R423_STRING(actor.side) !== R423_STRING(side)) {
      throw r423Error('R423 target enumeration is bound to the exact living current account actor and mapped source battle key', 'R423_TARGET_DECISION_BINDING_MISMATCH');
    }

    // Reuse R422's whole-descriptor integrity check. It binds match, cursor,
    // turn, actor, account, page USER_ID type and every raw me.skills field.
    const resolvedDescriptor = resolveCurrentViewerSkillDescriptorBinding(context, actorId, skill.name);
    if (!resolvedDescriptor || !resolvedDescriptor.descriptor) {
      throw r423Error(`R423 cannot resolve the same-response descriptor for ${skill.name}`, 'R423_TARGET_DESCRIPTOR_MISSING');
    }
    const descriptor = resolvedDescriptor.descriptor;
    const liveSkills = [];
    for (let index = 0; index < inventorySkillRows.length; index += 1) {
      const row = inventorySkillRows[index];
      if (row.name === skill.name) r423ArrayAppend(liveSkills, row);
    }
    if (liveSkills.length !== 1 || R423_STRING(liveSkills[0].id) !== R423_STRING(descriptor.id)
        || R423_STRING(liveSkills[0].targetType ?? '') !== R423_STRING(descriptor.targetType ?? '')) {
      throw r423Error(`R423 descriptor identity is not unique/current for ${skill.name}`, 'R423_TARGET_DESCRIPTOR_IDENTITY_MISMATCH');
    }

    // Current combat rosters are bounded. Indexed arrays avoid page-owned
    // iterators and mutable Map/Set methods after the descriptor callback.
    const responseRoster = [];
    const allyRows = normalized.teams.ally;
    const enemyRows = normalized.teams.enemy;
    for (let index = 0; index < allyRows.length; index += 1) {
      r423ArrayAppend(responseRoster, allyRows[index]);
    }
    for (let index = 0; index < enemyRows.length; index += 1) {
      r423ArrayAppend(responseRoster, enemyRows[index]);
    }
    const liveByKey = [];
    for (let index = 0; index < responseRoster.length; index += 1) {
      const unit = responseRoster[index];
      const key = R423_STRING(unit.key);
      if (r423HasKey(liveByKey, key)) {
        throw r423Error('R423 source roster contains duplicate keys', 'R423_TARGET_CLIENT_ROSTER_DUPLICATE');
      }
      r423ArrayAppend(liveByKey, { key, value: unit });
    }
    const nativeIds = R423_OBJECT_KEYS(nativeIdToBattleKey);
    if (nativeIds.length !== roster.length) {
      throw r423Error('R423 native ID bridge must cover the complete Engine roster exactly once', 'R423_TARGET_NATIVE_ROSTER_INCOMPLETE');
    }
    // The adapter roster binds Engine-local IDs to response battle keys and
    // verifies value consistency only. Source member types must come from the
    // normalized same-response R244 rows above, never from adapter metadata.
    const nativeIdByBattleKey = [];
    const liveByNativeId = [];
    const mappedBattleKeys = [];
    for (let index = 0; index < roster.length; index += 1) {
      const unit = roster[index];
      const id = R423_STRING(unit?.id ?? '');
      const mappedKey = id && r423HasOwn(nativeIdToBattleKey, id)
        ? R423_STRING(nativeIdToBattleKey[id] ?? '') : '';
      const live = mappedKey ? r423Lookup(liveByKey, mappedKey) : null;
      const hpSourceState = responseSourceFieldStateOf(readNormalizedSourceFieldState, live, 'hp');
      const nativeHasHp = r423HasOwn(unit || {}, 'hp');
      const hpMatchesSource = hpSourceState === 'absent'
        ? !nativeHasHp && live?.hp === null
        : hpSourceState === 'undefined'
          ? nativeHasHp && unit.hp === undefined && live?.hp === null
          : hpSourceState === 'null'
            ? nativeHasHp && unit.hp === null && live?.hp === null
            : nativeHasHp && typeof unit.hp === 'number' && R423_NUMBER_IS_FINITE(unit.hp)
              && unit.hp === live?.hp;
      if (!id || !mappedKey || r423HasKey(nativeIdByBattleKey, mappedKey)
          || !live || R423_STRING(unit.side) !== R423_STRING(live.side)
          || unit.alive !== live.alive || !hpMatchesSource) {
        throw r423Error('R423 native/source roster identity mapping is inconsistent', 'R423_TARGET_NATIVE_ROSTER_MISMATCH');
      }
      r423ArrayAppend(nativeIdByBattleKey, { key: mappedKey, value: id });
      r423ArrayAppend(liveByNativeId, { key: id, value: live });
      r423ArrayAppend(mappedBattleKeys, mappedKey);
    }
    if (liveByNativeId.length !== liveByKey.length
        || mappedBattleKeys.length !== liveByKey.length) {
      throw r423Error('R423 native roster does not account for every R244 combatant exactly once', 'R423_TARGET_NATIVE_ROSTER_INCOMPLETE');
    }
    for (let index = 0; index < liveByKey.length; index += 1) {
      if (!r423ArrayContains(mappedBattleKeys, liveByKey[index].key)) {
        throw r423Error('R423 native roster does not account for every R244 combatant exactly once', 'R423_TARGET_NATIVE_ROSTER_INCOMPLETE');
      }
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
    const makeUnresolved = inputs => ({
      decisionBinding: r423Clone(callbackBinding),
      status: 'unresolved',
      reasonCode: 'target_set_input_unknown',
      unresolvedInputs: r423UniqueSortedStrings(inputs),
      evidence: r423ArrayContains(inputs, 'sameSideRoster.reviveShieldAmount')
          || r423ArrayContains(inputs, 'sameSideRoster.reviveShieldTurns')
        ? `${evidence}; prior Revive shield amount and recipient-owner-turn clock must be explicit, correctly typed same-response own-data observations on every defeated candidate; missing values remain unobserved, not zero`
        : evidence,
      // A projection that proves only HP/life/shield source types is not a
      // complete Revive candidate-coverage receipt while its separate prior
      // recipient-owner-turn clock remains unobserved.
      ...(reviveRecipientStateProjection
          && reviveRecipientStateProjection.completeness === 'incomplete'
        ? { reviveRecipientStateProjection } : {})
    });
    const unresolved = (...inputs) => makeUnresolved(inputs);

    // The current actor's me.skills inventory is server-returned. Canonical
    // skill rules define target semantics; the complete live roster—not
    // rendered browser cards—defines the candidate target IDs.
    const isSanctifiedBreach = skill.name === 'Sanctified Breach' && skill.kind === 'support';
    const isAegisIntervention = skill.name === 'Aegis Intervention' && skill.kind === 'atk';
    if (skill.name === 'Aegis Intervention' && !isAegisIntervention) {
      return unresolved('nativeSkillTargetSemantics');
    }
    let expectedTargetType = null;
    if (isSanctifiedBreach) expectedTargetType = 'party';
    else if (skill.kind === 'atk') expectedTargetType = 'enemy';
    else if (skill.kind === 'heal') expectedTargetType = 'ally_alive';
    else if (skill.kind === 'revive') expectedTargetType = 'ally_dead';
    else return unresolved('nativeSkillTargetSemantics');

    const actualTargetType = liveSkills[0].targetType;
    // Aegis is enumerated only for the canonical server-bound enemy target
    // descriptor. Preserve the distinct unresolved transport disposition
    // when the descriptor is absent or differently bound.
    if (isAegisIntervention && actualTargetType !== 'enemy') {
      return unresolved('aegisRecipientSet', 'targetTransport');
    }
    const selfHeal = skill.kind === 'heal' && actualTargetType === 'self';
    if (actualTargetType !== expectedTargetType && !selfHeal) {
      return unresolved('nativeSkillKindToRuntimeTargetMapping', 'me.skills.target=' + R423_STRING(actualTargetType));
    }

    const targetSide = skill.kind === 'atk'
      ? (R423_STRING(side) === 'ally' ? 'enemy' : 'ally') : R423_STRING(side);
    if (isSanctifiedBreach) {
      const sideCounts = { ally: 0, enemy: 0 };
      for (let index = 0; index < responseRoster.length; index += 1) {
        const unitSide = R423_STRING(responseRoster[index].side);
        if (!r423HasOwn(sideCounts, unitSide)) {
          return unresolved('R443ExactFiveVFiveRosterSide');
        }
        sideCounts[unitSide] += 1;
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
    const targetDomain = [];
    if (selfHeal) {
      const selfTarget = r423Lookup(liveByKey, R423_STRING(normalized.turn.key));
      if (selfTarget) r423ArrayAppend(targetDomain, selfTarget);
    } else {
      for (let index = 0; index < responseRoster.length; index += 1) {
        const unit = responseRoster[index];
        if (R423_STRING(unit.side) === targetSide) r423ArrayAppend(targetDomain, unit);
      }
    }
    let incompleteTargetDomain = false;
    for (let index = 0; index < targetDomain.length; index += 1) {
      const unit = targetDomain[index];
      const hpSourceState = responseSourceFieldStateOf(readNormalizedSourceFieldState, unit, 'hp');
      const hpHasNumericJsonType = hpSourceState === 'number_zero' || hpSourceState === 'number_positive';
      const aliveSourceState = responseSourceFieldStateOf(readNormalizedSourceFieldState, unit, 'alive');
      const aliveHasSupportedJsonType = r423ArrayContains(
        ['boolean_true', 'boolean_false', 'number_zero', 'number_one'], aliveSourceState);
      if (!hpHasNumericJsonType || !aliveHasSupportedJsonType
          || typeof unit.alive !== 'boolean'
          || typeof unit.hp !== 'number' || !R423_NUMBER_IS_FINITE(unit.hp) || unit.hp < 0
          || unit.alive !== (unit.hp > 0)) {
        incompleteTargetDomain = true;
        break;
      }
    }
    if (incompleteTargetDomain) return unresolved('targetSideLifeState');

    let aegisRecipientSets = null;
    if (isAegisIntervention) {
      // Aegis recipients are living same-side non-actor allies. Their life
      // state must be source-typed before an absent protection ledger can be
      // treated as a blocker; an unknown row cannot be silently excluded.
      const actorBattleKey = R423_STRING(normalized.turn.key);
      const recipientDomain = [];
      for (let index = 0; index < responseRoster.length; index += 1) {
        const unit = responseRoster[index];
        if (R423_STRING(unit.side) === R423_STRING(side)
            && R423_STRING(unit.key) !== actorBattleKey) {
          r423ArrayAppend(recipientDomain, unit);
        }
      }
      for (let index = 0; index < recipientDomain.length; index += 1) {
        const unit = recipientDomain[index];
        const hpSourceState = responseSourceFieldStateOf(readNormalizedSourceFieldState, unit, 'hp');
        const hpHasNumericJsonType = hpSourceState === 'number_zero' || hpSourceState === 'number_positive';
        const aliveSourceState = responseSourceFieldStateOf(readNormalizedSourceFieldState, unit, 'alive');
        const aliveHasSupportedJsonType = r423ArrayContains(
          ['boolean_true', 'boolean_false', 'number_zero', 'number_one'], aliveSourceState);
        if (!hpHasNumericJsonType || !aliveHasSupportedJsonType
            || typeof unit.alive !== 'boolean'
            || typeof unit.hp !== 'number' || !R423_NUMBER_IS_FINITE(unit.hp) || unit.hp < 0
            || unit.alive !== (unit.hp > 0)) {
          return unresolved('sameSideRosterLifeState');
        }
      }

      try {
        aegisRecipientSets = AegisRecipientSets.listAegisRecipientSets(roster, actor);
      } catch (error) {
        const code = r423OwnDataValue(error, 'code');
        const field = r423OwnDataValue(error, 'field');
        const ledgerFields = ['aegisProtections', 'source', 'protectorId',
          'actionsRemaining', 'sacredOathExtended'];
        if (code === 'STRATEGY_AEGIS_STATE_INVALID'
            && r423ArrayContains(ledgerFields, field)) {
          return unresolved('sameSideRoster.aegisProtections');
        }
        throw error;
      }
    }

    // Candidate eligibility depends on prior amount/clock only for a
    // currently defeated recipient. The separate recipient-state diagnostic
    // retains unknown optional fields on living allies too, which withholds an
    // R489 state-coverage receipt without blocking an exhaustive empty set.
    // Aggregate shield === 0 cannot stand in for either prior Revive value.
    if (skill.kind === 'revive') {
      const unresolvedReviveState = [];
      for (let index = 0; index < targetDomain.length; index += 1) {
        const unit = targetDomain[index];
        if (unit.alive !== false || unit.hp !== 0) continue;
        const amountState = responseSourceFieldStateOf(
          readNormalizedSourceFieldState, unit, 'reviveShieldAmount');
        const turnsState = responseSourceFieldStateOf(
          readNormalizedSourceFieldState, unit, 'reviveShieldTurns');
        if (!r423ArrayContains(['number_zero', 'number_positive'], amountState)) {
          r423ArrayAppend(unresolvedReviveState, 'sameSideRoster.reviveShieldAmount');
        }
        if (!r423ArrayContains(['number_zero', 'number_positive'], turnsState)) {
          r423ArrayAppend(unresolvedReviveState, 'sameSideRoster.reviveShieldTurns');
        }
      }
      if (unresolvedReviveState.length) return makeUnresolved(unresolvedReviveState);
    }

    const targetIds = [];
    for (let index = 0; index < targetDomain.length; index += 1) {
      const target = targetDomain[index];
      const isEligible = skill.kind === 'atk' || skill.kind === 'heal' || isSanctifiedBreach
        ? target.alive === true && R423_NUMBER(target.hp) > 0
        : skill.kind === 'revive' && target.alive === false && R423_NUMBER(target.hp) === 0;
      if (isEligible) {
        r423ArrayAppend(targetIds,
          r423Lookup(nativeIdByBattleKey, R423_STRING(target.key)));
      }
    }
    for (let index = 0; index < targetIds.length; index += 1) {
      if (!targetIds[index]) return unresolved('responseTargetMissingNativeIdentity');
    }

    if (isSanctifiedBreach) {
      // The maintained R443 envelope requires the complete five-recipient
      // same-side living party set, including the current caster. A partial
      // living set is not a legal support target partition.
      if (targetIds.length !== 5) return unresolved('completeLivingPartyRecipientSet');
      const actorNativeId = r423Lookup(nativeIdByBattleKey, R423_STRING(normalized.turn.key));
      if (!actorNativeId || !r423ArrayContains(targetIds, actorNativeId)) {
        return unresolved('livingPartyCasterMembership');
      }
    }

    for (let index = 0; index < targetIds.length; index += 1) {
      const id = targetIds[index];
      const target = r423Lookup(liveByNativeId, id);
      if (!target || R423_STRING(target.side) !== targetSide) {
        return unresolved('ruleDerivedTargetOutsideRosterPartitionOrVacantSlot');
      }
      if (skill.kind === 'atk' && !(target.alive === true && R423_NUMBER(target.hp) > 0)) {
        return unresolved('ruleDerivedEnemyTargetLifeStateMismatch');
      }
      if ((skill.kind === 'heal' || isSanctifiedBreach)
          && !(target.alive === true && R423_NUMBER(target.hp) > 0)) {
        return unresolved(isSanctifiedBreach
          ? 'ruleDerivedLivingPartyRecipientLifeStateMismatch'
          : 'ruleDerivedLivingAllyTargetLifeStateMismatch');
      }
      if (skill.kind === 'revive' && !(target.alive === false && R423_NUMBER(target.hp) === 0)) {
        return unresolved('ruleDerivedDefeatedAllyTargetLifeStateMismatch');
      }
    }
    const uniqueTargetIds = [];
    for (let index = 0; index < targetIds.length; index += 1) {
      if (r423ArrayContains(uniqueTargetIds, targetIds[index])) {
        return unresolved('duplicateRuntimeRosterTargetIds');
      }
      r423ArrayAppend(uniqueTargetIds, targetIds[index]);
    }

    const eligible = targetIds;
    const targetEvidence = isSanctifiedBreach
      ? evidence + '; R443/R187: same-response me.skills target=party plus the exact 5v5 roster binds the complete five living same-side recipients including the caster; Party AP refresh/stacking remains a separate action-envelope precondition'
      : isAegisIntervention
        ? evidence + '; Aegis recipient alternatives use the shared complete-roster Engine aegisProtections ledger contract; R244 display effects are not substituted, and any missing or malformed participant ledger leaves the target set unresolved'
        : evidence;
    const exclusions = [];
    for (let index = 0; index < responseRoster.length; index += 1) {
      const unit = responseRoster[index];
      const id = r423Lookup(nativeIdByBattleKey, R423_STRING(unit.key));
      if (!id) {
        r423ArrayAppend(exclusions, {
          unitId: 'unmapped_response_unit',
          reason: 'native_identity_missing',
          evidence: targetEvidence
        });
        continue;
      }
      if (r423ArrayContains(eligible, id)) continue;
      const reason = R423_STRING(unit.side) !== targetSide ? 'wrong_side'
        : selfHeal ? 'not_self_target'
          : skill.kind === 'atk' || skill.kind === 'heal' || isSanctifiedBreach ? 'not_living'
            : skill.kind === 'revive' ? 'not_defeated' : 'not_eligible_under_native_target_rule';
      r423ArrayAppend(exclusions, { unitId: id, reason, evidence: targetEvidence });
    }
    const targets = [];
    if (isSanctifiedBreach) {
      r423ArrayAppend(targets, { targetCount: targetIds.length });
    } else if (isAegisIntervention) {
      for (let targetIndex = 0; targetIndex < targetIds.length; targetIndex += 1) {
        for (let recipientIndex = 0; recipientIndex < aegisRecipientSets.length; recipientIndex += 1) {
          r423ArrayAppend(targets, {
            targetId: targetIds[targetIndex],
            metadata: { aegisRecipientIds: r423ArrayCopy(aegisRecipientSets[recipientIndex]) }
          });
        }
      }
    } else {
      for (let index = 0; index < targetIds.length; index += 1) {
        r423ArrayAppend(targets, { targetId: targetIds[index] });
      }
    }
    const evaluatedUnitIds = [];
    for (let index = 0; index < responseRoster.length; index += 1) {
      r423ArrayAppend(evaluatedUnitIds,
        r423Lookup(nativeIdByBattleKey, R423_STRING(responseRoster[index].key)));
    }
    return {
      complete: true,
      evidence: targetEvidence,
      decisionBinding: r423Clone(callbackBinding),
      targets,
      coverage: {
        evaluatedUnitIds,
        eligibleUnitIds: r423ArrayCopy(targetIds),
        excludedUnits: exclusions
      },
      ...(reviveRecipientStateProjection ? { reviveRecipientStateProjection } : {})
    };
  };
}

module.exports = Object.freeze({ SCHEMA, createCurrentViewerR244TargetProviderR423 });
