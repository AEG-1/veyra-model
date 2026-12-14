'use strict';

const { sha256Hex } = __require('src/core/sha256.js');

const PROVIDER_ID = 'veyra.opponent_runtime_state_belief';
const PROVIDER_VERSION = '1.0.0';
const BELIEF_SCHEMA = 'veyra.opponent_runtime_state_belief.v1';
const FEATURE_SCHEMA = 'veyra.opponent_runtime_state_features.v1';
const SOURCE = 'pvp_battle_state.php';
const ENGINE_PROFILE_FIELDS = Object.freeze([
  'attackCore',
  'attackEquipment',
  'petAttackContribution',
  'defenseCore',
  'defenseEquipment',
  'petDefenseContribution',
  'petDefenseRaw'
]);
const AUXILIARY_PROFILE_FIELDS = Object.freeze(['petAttackRaw']);

const PUBLIC_FIELDS = Object.freeze([
  { name: 'role', wire: 'role' },
  { name: 'hp', wire: 'hp' },
  { name: 'maxHP', wire: 'hpMax' },
  { name: 'alive', wire: 'alive' },
  { name: 'shield', wire: 'shield' },
  { name: 'tokens', wire: 'tokens' },
  { name: 'tokensMax', wire: 'tokensMax' },
  { name: 'class', wire: 'advancedClassName' },
  { name: 'classSlug', wire: 'advancedClassSlug' },
  { name: 'resourceName', wire: 'advancedResourceName' },
  { name: 'resource', wire: 'advancedResource' },
  { name: 'resourceMax', wire: 'advancedResourceMax' },
  { name: 'effects', wire: 'effects' }
]);

const PRIVATE_UNOBSERVED_DIMENSIONS = Object.freeze([
  'character.level',
  'character.baseStats',
  'equipment.itemLevel',
  'equipment.upgrades',
  'equipment.affixes',
  'equipment.setEffects',
  'pet.identity',
  'pet.level',
  'pet.traits',
  'pet.passives',
  'skills.inventory',
  'skills.ranks',
  'skills.passives',
  'skills.loadout',
  'cooldowns.private'
]);

const CHANNEL_SPECS = Object.freeze({
  actor: Object.freeze({
    attackCore: { path: ['actorCombatStats', 'attack', 'core', 'effective'], field: 'attack_core_effective' },
    attackEquipment: { path: ['actorCombatStats', 'attack', 'equipment', 'effective'], field: 'equipment_attack' },
    petAttackContribution: { path: ['actorCombatStats', 'attack', 'pet', 'contribution'], field: 'pet_attack_contribution' },
    petAttackRaw: { path: ['actorCombatStats', 'attack', 'pet', 'rawTotal'], field: 'pet_attack_raw_total' },
    defenseCore: { path: ['actorCombatStats', 'defense', 'coreEffective'], field: 'attacker_defense_core_effective' },
    defenseEquipment: { path: ['actorCombatStats', 'defense', 'equipmentEffective'], field: 'attacker_equipment_defense' },
    petDefenseRaw: { path: ['actorCombatStats', 'defense', 'petDefenseRawTotal'], field: 'attacker_pet_defense_raw_total' }
  }),
  target: Object.freeze({
    attackCore: { path: ['targetCombatStats', 'attack', 'coreEffective'], field: 'defender_attack_core_effective' },
    attackEquipment: { path: ['targetCombatStats', 'attack', 'equipmentEffective'], field: 'defender_equipment_attack' },
    petAttackRaw: { path: ['targetCombatStats', 'attack', 'petAttackRawTotal'], field: 'defender_pet_attack_raw_total' },
    defenseCore: { path: ['targetCombatStats', 'defense', 'core', 'effective'], field: 'defense_core_effective' },
    defenseEquipment: { path: ['targetCombatStats', 'defense', 'equipment', 'effective'], field: 'equipment_defense' },
    petDefenseContribution: { path: ['targetCombatStats', 'defense', 'pet', 'contribution'], field: 'pet_defense_contribution' },
    petDefenseRaw: { path: ['targetCombatStats', 'defense', 'pet', 'rawTotal'], field: 'pet_defense_raw_total' }
  })
});

const CONFIG_DESCRIPTOR = Object.freeze({
  providerId: PROVIDER_ID,
  providerVersion: PROVIDER_VERSION,
  source: SOURCE,
  currentRosterScope: 'same_response_public_roster_fields_only',
  exchangeScope: 'exact_actor_or_target_formula_snapshot_this_exchange_only',
  persistentProfilePromotion: 'forbidden_without_same_actor_current_profile_or_explicit_state_rule',
  worldLikelihoods: 'uncalibrated_not_assigned',
  engineProfileFields: ENGINE_PROFILE_FIELDS,
  auxiliaryProfileFields: AUXILIARY_PROFILE_FIELDS,
  privateUnobservedDimensions: PRIVATE_UNOBSERVED_DIMENSIONS
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue(value[key])]));
  }
  return value;
}

function stableJson(value) {
  return JSON.stringify(stableValue(value));
}

function sha256(value) {
  return sha256Hex(typeof value === 'string' ? value : stableJson(value));
}

function ownField(record, key) {
  if (!isRecord(record)) return { present: false, status: 'malformed_parent' };
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch (_error) {
    return { present: true, status: 'reflection_error' };
  }
  if (!descriptor) return { present: false, status: 'absent' };
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { present: true, status: 'accessor' };
  }
  return { present: true, value: descriptor.value, status: 'present' };
}

function readPath(root, path) {
  let current = root;
  for (const segment of path) {
    const next = ownField(current, segment);
    if (!next.present) return { present: false, status: next.status };
    if (next.status !== 'present') return { present: true, status: next.status };
    current = next.value;
  }
  return { present: true, value: current, status: 'present' };
}

function classifyValue(value) {
  if (value === undefined) return 'explicit_undefined';
  if (value === null) return 'explicit_null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'malformed_non_finite_number';
    if (value === 0) return 'observed_numeric_zero';
    if (value > 0) return 'observed_numeric_positive';
    return 'observed_numeric_negative';
  }
  if (typeof value === 'boolean') return value ? 'observed_boolean_true' : 'observed_boolean_false';
  if (typeof value === 'string') return value.trim() ? 'malformed_numeric_string_or_text' : 'malformed_empty_string';
  return 'malformed_non_scalar';
}

function strictProfileNumber(read) {
  if (!read.present) return { knownness: read.status, value: null };
  if (read.status !== 'present') return { knownness: 'malformed_' + read.status, value: null };
  const knownness = classifyValue(read.value);
  if (knownness === 'observed_numeric_zero' || knownness === 'observed_numeric_positive') {
    return { knownness, value: read.value };
  }
  return { knownness, value: null };
}

function safePublicValue(fieldName, value) {
  if (fieldName !== 'effects') {
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
    return undefined;
  }
  if (!Array.isArray(value)) return undefined;
  const rows = [];
  for (const row of value) {
    if (!isRecord(row)) continue;
    const projected = {};
    for (const key of ['key', 'kind', 'label', 'turns', 'value']) {
      const member = ownField(row, key);
      if (!member.present || member.status !== 'present') continue;
      const scalar = member.value;
      if (scalar === null || ['string', 'number', 'boolean'].includes(typeof scalar)) {
        projected[key] = scalar;
      }
    }
    if (Object.keys(projected).length) rows.push(projected);
  }
  return rows;
}

function projectCurrentPublicState(unit) {
  const fields = ownField(unit, 'fields');
  const source = fields.present && fields.status === 'present' && isRecord(fields.value)
    ? fields.value : {};
  const projected = {};
  for (const spec of PUBLIC_FIELDS) {
    let sourceField = spec.wire;
    let read = ownField(source, sourceField);
    if (spec.name === 'class' && (!read.present || read.value == null || read.value === '')) {
      sourceField = 'role';
      read = ownField(source, sourceField);
    }
    const knownness = !read.present ? read.status
      : read.status !== 'present' ? 'malformed_' + read.status
        : classifyValue(read.value);
    const value = read.present && read.status === 'present'
      ? safePublicValue(spec.name, read.value) : undefined;
    projected[spec.name] = {
      value: value === undefined ? null : value,
      knownness: value === undefined && knownness.startsWith('observed_')
        ? 'malformed_public_value' : knownness,
      evidenceClass: 'observed_context',
      temporalScope: 'current_same_response_roster',
      sourcePath: 'teams.' + unit.side + '.players_by_num.' + unit.slot + '.' + sourceField
    };
  }
  return projected;
}

function requireDigest(value, label) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/i.test(value)) {
    throw new TypeError(label + ' must be a 64-character SHA-256 hex digest');
  }
  return value.toLowerCase();
}

function normalizeDecisionCursor(cursor, expectedTurnNo) {
  if (!isRecord(cursor)) throw new TypeError('decisionCursor is required');
  const turnNo = ownField(cursor, 'turnNo');
  const actionIndex = ownField(cursor, 'actionIndex');
  const eventOrder = ownField(cursor, 'eventOrder');
  if (!turnNo.present || turnNo.status !== 'present'
      || !Number.isSafeInteger(turnNo.value) || turnNo.value < 0
      || !actionIndex.present || actionIndex.status !== 'present'
      || !(actionIndex.value === null || (Number.isSafeInteger(actionIndex.value) && actionIndex.value >= 0))
      || !eventOrder.present || eventOrder.status !== 'present'
      || !(eventOrder.value === null || (Number.isSafeInteger(eventOrder.value) && eventOrder.value >= 0))) {
    throw new TypeError('decisionCursor must explicitly provide safe turnNo and nullable actionIndex/eventOrder values');
  }
  if (turnNo.value !== expectedTurnNo) {
    throw new TypeError('decisionCursor.turnNo must match the same-response roster/log turn');
  }
  return { turnNo: turnNo.value, actionIndex: actionIndex.value, eventOrder: eventOrder.value };
}

function validateObservationBatch(batch, matchId) {
  if (!isRecord(batch) || batch.schemaVersion !== '1.2.0'
      || batch.source !== SOURCE
      || String(batch.matchId) !== String(matchId)
      || !Number.isSafeInteger(batch.turnNo) || batch.turnNo < 0
      || !Number.isSafeInteger(batch.lastLogId) || batch.lastLogId < 0
      || !Array.isArray(batch.rosterState) || !Array.isArray(batch.attackObservations)
      || !isRecord(batch.cursor)) {
    throw new TypeError('observationBatch must be an exact R246 state-response observation');
  }
  const sinceLogId = batch.cursor.sinceLogId;
  const lastLogId = batch.cursor.lastLogId;
  if (lastLogId !== batch.lastLogId
      || !(sinceLogId === null || (Number.isSafeInteger(sinceLogId) && sinceLogId >= 0))
      || typeof batch.cursor.status !== 'string') {
    throw new TypeError('observationBatch cursor must retain its exact response watermark and since_log_id');
  }
  return {
    sinceLogId,
    lastLogId,
    status: batch.cursor.status,
    contiguous: batch.cursor.status === 'contiguous_response_batch_only'
  };
}

function profileChannelsForObservation(observation, role) {
  const specs = CHANNEL_SPECS[role];
  const channels = {};
  const profileValues = {};
  for (const field of [...ENGINE_PROFILE_FIELDS, ...AUXILIARY_PROFILE_FIELDS]) {
    const spec = specs[field];
    if (!spec) {
      channels[field] = { value: null, knownness: 'not_projected_for_exchange_role' };
      continue;
    }
    const read = readPath(observation, spec.path);
    const normalized = strictProfileNumber(read);
    channels[field] = {
      value: normalized.value,
      knownness: normalized.knownness,
      evidenceClass: 'observed_context',
      temporalScope: 'this_exchange_only',
      sourcePath: 'new_logs[id=' + observation.logId + '].details.formula.' + spec.field
    };
    if (normalized.value !== null) profileValues[field] = normalized.value;
  }
  return { channels, profileValues };
}

function makeExchangeObservation(observation, role, unitRef) {
  const profile = profileChannelsForObservation(observation, role);
  const skill = ownField(observation, 'skill');
  const skillRecord = skill.present && skill.status === 'present' && isRecord(skill.value)
    ? skill.value : {};
  const skillName = ownField(skillRecord, 'name');
  const logId = observation.logId;
  const evidenceRef = 'live-response:' + observation.matchId + ':log:' + logId;
  const safeEvidence = {
    matchId: observation.matchId,
    logId,
    unitRef,
    role,
    source: SOURCE,
    sourcePath: 'new_logs[id=' + logId + '].details.formula',
    channels: profile.channels,
    skillName: skillName.present && skillName.status === 'present'
      && typeof skillName.value === 'string' ? skillName.value : null
  };
  return {
    matchId: observation.matchId,
    logId,
    unitRef,
    role,
    observationKind: 'attack_exchange_formula_snapshot',
    temporalScope: 'this_exchange_only',
    currentStatsPromotion: 'forbidden_without_newer_observation_or_explicit_state_rule',
    evidenceClass: 'observed_context',
    evidenceRef,
    evidenceSha256: sha256(safeEvidence),
    skillName: safeEvidence.skillName,
    channels: profile.channels,
    profileValues: profile.profileValues
  };
}

function unitStructuralIdentity(unit) {
  const sideRead = ownField(unit, 'side');
  const slotRead = ownField(unit, 'slot');
  const keyRead = ownField(unit, 'unitKey');
  if (!sideRead.present || sideRead.status !== 'present'
      || !['ally', 'enemy'].includes(sideRead.value)
      || !slotRead.present || slotRead.status !== 'present'
      || typeof slotRead.value !== 'string' || !slotRead.value.trim()
      || !keyRead.present || keyRead.status !== 'present'
      || typeof keyRead.value !== 'string' || !keyRead.value.trim()) {
    throw new TypeError('R246 roster rows require side, slot and unitKey source bindings');
  }
  return {
    side: sideRead.value,
    slot: slotRead.value,
    unitKey: keyRead.value,
    ref: sideRead.value + ':' + slotRead.value
  };
}

function currentStatFieldPresence(unit) {
  const read = ownField(unit, 'combatStatFieldsPresent');
  if (!read.present || read.status !== 'present' || !Array.isArray(read.value)) return [];
  return read.value.filter(value => typeof value === 'string');
}

function makeUnknownAlternative(unitRef) {
  return {
    id: 'current-private-profile-unknown',
    unitRef,
    kind: 'unknown_current_profile',
    evidenceClass: 'unknown',
    assumption: null,
    profileValues: {},
    missingEngineFields: ENGINE_PROFILE_FIELDS.slice(),
    simulatable: false,
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned',
    evidenceRefs: []
  };
}

function makeCarryForwardAlternative(unitRef, latest, cursorContiguous) {
  const values = { ...latest.profileValues };
  const missing = ENGINE_PROFILE_FIELDS.filter(field => !Object.prototype.hasOwnProperty.call(values, field));
  return {
    id: 'conditional-carry-forward-log-' + latest.logId,
    unitRef,
    kind: 'conditional_latest_exchange_profile',
    evidenceClass: 'simulator_assumption',
    assumption: 'The latest observed exchange components remain unchanged through this decision cursor. This is a conditional world only; the source does not establish a persistent current profile or a loadout revision.',
    temporalScope: 'conditional_from_this_exchange_to_decision_cursor',
    sourceTemporalScope: 'this_exchange_only',
    responseBatchContiguous: cursorContiguous,
    profileValues: values,
    missingEngineFields: missing,
    simulatable: missing.length === 0,
    probability: null,
    probabilityStatus: 'uncalibrated_not_assigned',
    evidenceRefs: [latest.evidenceRef],
    profileEvidenceRevision: sha256({
      unitRef,
      logId: latest.logId,
      profileValues: values,
      channels: latest.channels
    })
  };
}

function productAlternatives(opponents, maxWorlds) {
  let theoreticalCount = 1;
  for (const opponent of opponents) {
    theoreticalCount *= opponent.latentAlternatives.length;
    if (!Number.isSafeInteger(theoreticalCount)) {
      theoreticalCount = Number.MAX_SAFE_INTEGER;
      break;
    }
  }
  if (theoreticalCount > maxWorlds) {
    return {
      theoreticalCount,
      worlds: [],
      complete: false,
      status: 'incomplete_product_not_enumerated',
      omittedCount: theoreticalCount
    };
  }
  const worlds = [];
  const selected = [];
  function visit(index) {
    if (index === opponents.length) {
      const alternatives = selected.map((alternative, i) => ({
        unitRef: opponents[i].ref,
        alternativeId: alternative.id,
        kind: alternative.kind,
        evidenceClass: alternative.evidenceClass
      }));
      const actorProfiles = {};
      const assumptions = [];
      const evidenceRefs = [];
      let simulatable = true;
      for (let i = 0; i < selected.length; i += 1) {
        const alternative = selected[i];
        actorProfiles[opponents[i].ref] = { ...alternative.profileValues };
        if (alternative.assumption) assumptions.push({
          unitRef: opponents[i].ref,
          alternativeId: alternative.id,
          text: alternative.assumption
        });
        evidenceRefs.push(...alternative.evidenceRefs);
        if (!alternative.simulatable) simulatable = false;
      }
      const identity = { alternatives, actorProfiles };
      worlds.push({
        id: 'opponent-world:' + sha256(identity).slice(0, 20),
        alternatives,
        actorProfiles,
        assumptions,
        evidenceRefs: [...new Set(evidenceRefs)].sort(),
        simulatable,
        probability: null,
        probabilityStatus: 'uncalibrated_not_assigned'
      });
      return;
    }
    for (const alternative of opponents[index].latentAlternatives) {
      selected.push(alternative);
      visit(index + 1);
      selected.pop();
    }
  }
  visit(0);
  return {
    theoreticalCount,
    worlds,
    complete: worlds.length === theoreticalCount,
    status: 'complete_enumeration',
    omittedCount: 0
  };
}

function buildOpponentRuntimeStateBelief({
  matchId,
  decisionCursor,
  currentViewerBinding,
  observationBatch,
  providerSourceSha256,
  maxWorlds = 256
} = {}) {
  if (!(typeof matchId === 'string' || (typeof matchId === 'number' && Number.isSafeInteger(matchId)))
      || String(matchId).trim() === '' || Number(matchId) < 1) {
    throw new TypeError('matchId must be a positive same-match identity');
  }
  requireDigest(providerSourceSha256, 'providerSourceSha256');
  if (!Number.isSafeInteger(maxWorlds) || maxWorlds < 1 || maxWorlds > 256) {
    throw new RangeError('maxWorlds must be an integer in [1,256]');
  }
  const batchCursor = validateObservationBatch(observationBatch, matchId);
  const cursor = normalizeDecisionCursor(decisionCursor, observationBatch.turnNo);

  if (!isRecord(currentViewerBinding)
      || currentViewerBinding.currentViewerTurnVerified !== true
      || currentViewerBinding.source !== 'r244_same_response_turn_binding') {
    throw new TypeError('currentViewerBinding must carry the R244 same-response turn-owner binding');
  }
  const viewerKey = currentViewerBinding.unitKey;
  const viewerSide = currentViewerBinding.side;
  if (typeof viewerKey !== 'string' || !viewerKey.trim()
      || !['ally', 'enemy'].includes(viewerSide)) {
    throw new TypeError('currentViewerBinding requires its same-response unitKey and side');
  }

  const rosterByKey = new Map();
  const refs = new Set();
  const rosterUnits = observationBatch.rosterState.map((unit, index) => {
    const identity = unitStructuralIdentity(unit);
    if (rosterByKey.has(identity.side + '|' + identity.unitKey) || refs.has(identity.ref)) {
      throw new TypeError('R246 roster must have unique side/unitKey and structural slot identities');
    }
    rosterByKey.set(identity.side + '|' + identity.unitKey, { unit, identity });
    refs.add(identity.ref);
    return { unit, identity };
  });
  const viewer = rosterByKey.get(viewerSide + '|' + viewerKey);
  if (!viewer || viewer.identity.side !== viewerSide) {
    throw new TypeError('currentViewerBinding must resolve to an actor in the same-response roster');
  }
  const perspectiveRef = viewer.identity.ref;
  const opponents = rosterUnits
    .filter(row => row.identity.side !== viewerSide)
    .sort((a, b) => a.identity.slot.localeCompare(b.identity.slot))
    .map(({ unit, identity }) => {
      const publicState = projectCurrentPublicState(unit);
      const profileChannels = Object.fromEntries(ENGINE_PROFILE_FIELDS.map(field => [field, {
        value: null,
        knownness: 'not_observed_as_current_profile',
        evidenceClass: 'unknown',
        temporalScope: 'current_decision_state'
      }]));
      const directCombatStatFieldsPresent = currentStatFieldPresence(unit);
      const profileEvidence = [];
      const unmatchedObservationRefs = [];
      const observations = [];
      const unitLookupKey = identity.side + '|' + identity.unitKey;
      for (const observation of observationBatch.attackObservations) {
        if (!isRecord(observation)
            || String(observation.matchId) !== String(matchId)
            || !Number.isSafeInteger(observation.logId) || observation.logId < 1
            || observation.logId > batchCursor.lastLogId
            || observation.temporalScope !== 'this_exchange_only'
            || observation.currentStatsPromotion !== 'forbidden_without_newer_observation_or_explicit_state_rule') {
          continue;
        }
        const actor = observation.actor;
        const target = observation.target;
        const actorIdentity = isRecord(actor)
          ? rosterByKey.get(String(actor.side) + '|' + String(actor.unitKey)) : null;
        const targetIdentity = isRecord(target)
          ? rosterByKey.get(String(target.side) + '|' + String(target.unitKey)) : null;
        if (String(actor?.side) === identity.side && String(actor?.unitKey) === identity.unitKey) {
          if (!actorIdentity || actorIdentity.identity.ref !== identity.ref) {
            unmatchedObservationRefs.push('live-response:' + matchId + ':log:' + observation.logId);
            continue;
          }
          observations.push(makeExchangeObservation(observation, 'actor', identity.ref));
        }
        if (String(target?.side) === identity.side && String(target?.unitKey) === identity.unitKey) {
          if (!targetIdentity || targetIdentity.identity.ref !== identity.ref) {
            unmatchedObservationRefs.push('live-response:' + matchId + ':log:' + observation.logId);
            continue;
          }
          observations.push(makeExchangeObservation(observation, 'target', identity.ref));
        }
      }
      observations.sort((a, b) => a.logId - b.logId || a.role.localeCompare(b.role));
      const latest = observations.length ? observations[observations.length - 1] : null;
      const unknownAlternative = makeUnknownAlternative(identity.ref);
      const latentAlternatives = [unknownAlternative];
      if (latest && Object.keys(latest.profileValues).length) {
        latentAlternatives.push(makeCarryForwardAlternative(identity.ref, latest, batchCursor.contiguous));
      }
      const evidenceRefs = observations.map(row => row.evidenceRef);
      const profileEvidenceRevision = latest
        ? sha256({
          matchId,
          unitRef: identity.ref,
          logId: latest.logId,
          channels: latest.channels,
          profileValues: latest.profileValues
        }) : null;
      return {
        ref: identity.ref,
        side: identity.side,
        slot: identity.slot,
        publicState,
        currentPrivateProfile: {
          status: 'not_established_by_current_roster',
          channels: profileChannels,
          loadoutRevision: {
            value: null,
            knownness: 'not_exposed_in_current_source_contract'
          },
          profileEvidenceRevision,
          profileEvidenceRevisionMeaning: 'hash_of_latest_exchange_evidence_not_a_loadout_revision'
        },
        directCombatStatFieldsPresent,
        unobservedPrivateDimensions: PRIVATE_UNOBSERVED_DIMENSIONS.map(path => ({
          path,
          value: null,
          knownness: 'not_exposed_in_current_source_contract',
          evidenceClass: 'unknown'
        })),
        exchangeObservations: observations,
        latentAlternatives,
        evidenceRefs: [...new Set(evidenceRefs)].sort(),
        unmatchedObservationRefs: [...new Set(unmatchedObservationRefs)].sort()
      };
    });

  const worldCoverage = productAlternatives(opponents, maxWorlds);
  const evidenceProjection = {
    source: SOURCE,
    matchId: String(matchId),
    turnNo: observationBatch.turnNo,
    rosterState: rosterUnits.map(({ unit, identity }) => ({
      ref: identity.ref,
      side: identity.side,
      slot: identity.slot,
      fields: PUBLIC_FIELDS.map(spec => {
        const read = ownField(unit.fields, spec.wire);
        return {
          name: spec.name,
          knownness: !read.present ? read.status
            : read.status === 'present' ? classifyValue(read.value) : read.status
        };
      })
    })),
    opponents: opponents.map(unit => ({
      ref: unit.ref,
      profileEvidenceRevision: unit.currentPrivateProfile.profileEvidenceRevision,
      exchangeObservations: unit.exchangeObservations.map(row => ({
        logId: row.logId,
        role: row.role,
        evidenceSha256: row.evidenceSha256
      }))
    })),
    responseCursor: batchCursor
  };
  const evidenceSha256 = sha256(evidenceProjection);
  const decisionCursorSha256 = sha256(cursor);
  const evidenceRefs = [...new Set(opponents.flatMap(unit => unit.evidenceRefs))].sort();

  return {
    schema: BELIEF_SCHEMA,
    provider: {
      id: PROVIDER_ID,
      version: PROVIDER_VERSION,
      configSha256: sha256(CONFIG_DESCRIPTOR),
      sourceSha256: requireDigest(providerSourceSha256, 'providerSourceSha256')
    },
    matchId: String(matchId),
    perspective: {
      actorRef: perspectiveRef,
      side: viewerSide,
      binding: 'r244_same_response_turn_owner'
    },
    decisionCursor: cursor,
    decisionCursorSha256,
    sourceEvidence: {
      source: SOURCE,
      responseRef: 'live-response:' + String(matchId) + ':logs:'
        + (batchCursor.sinceLogId == null ? 'unassessed' : batchCursor.sinceLogId)
        + '-' + batchCursor.lastLogId,
      responseCursor: batchCursor,
      evidenceClass: 'observed_context',
      sha256: evidenceSha256,
      evidenceRefs
    },
    coverage: {
      opponentCount: opponents.length,
      responseBatchContiguous: batchCursor.contiguous,
      responseBatchStatus: batchCursor.status,
      observedExchangeCount: opponents.reduce((sum, unit) => sum + unit.exchangeObservations.length, 0),
      opponentsWithExchangeStats: opponents.filter(unit => unit.exchangeObservations.length > 0).length,
      currentPrivateProfilesEstablished: 0,
      privateProfileRevisionKnown: false,
      unobservedPrivateDimensionsPerOpponent: PRIVATE_UNOBSERVED_DIMENSIONS.length,
      worldCount: worldCoverage.worlds.length,
      theoreticalWorldCount: worldCoverage.theoreticalCount,
      worldsComplete: worldCoverage.complete,
      worldEnumerationStatus: worldCoverage.status,
      worldsOmitted: worldCoverage.omittedCount
    },
    opponents,
    worlds: worldCoverage.worlds,
    worldCoverage: {
      status: worldCoverage.status,
      completeEnumeration: worldCoverage.complete,
      generatedCount: worldCoverage.worlds.length,
      theoreticalCount: worldCoverage.theoreticalCount,
      omittedCount: worldCoverage.omittedCount,
      likelihoodsAssigned: false
    },
    authority: {
      opponentPrivateInventoryFetched: false,
      teammatePrivateInventoryFetched: false,
      publicWprSchemaModified: false,
      liveActionPermissionChanged: false
    }
  };
}

function projectOpponentRuntimeStateFeatures(belief) {
  if (!isRecord(belief) || belief.schema !== BELIEF_SCHEMA
      || !isRecord(belief.provider) || !isRecord(belief.decisionCursor)
      || !Array.isArray(belief.opponents)) {
    throw new TypeError('a versioned opponent runtime-state belief is required');
  }
  const features = [];
  for (const opponent of belief.opponents) {
    for (const [field, item] of Object.entries(opponent.publicState || {})) {
      features.push({
        actorRef: opponent.ref,
        field: 'public.' + field,
        value: item.value,
        knownness: item.knownness,
        evidenceClass: item.evidenceClass,
        temporalScope: item.temporalScope,
        sourcePath: item.sourcePath
      });
    }
    for (const [field, item] of Object.entries(opponent.currentPrivateProfile?.channels || {})) {
      features.push({
        actorRef: opponent.ref,
        field: 'private.' + field,
        value: null,
        knownness: item.knownness,
        evidenceClass: 'unknown',
        temporalScope: 'current_decision_state'
      });
    }
    for (const exchange of opponent.exchangeObservations || []) {
      for (const [field, item] of Object.entries(exchange.channels || {})) {
        features.push({
          actorRef: opponent.ref,
          field: 'exchange.' + field,
          value: item.value,
          knownness: item.knownness,
          evidenceClass: 'observed_context',
          temporalScope: 'this_exchange_only',
          evidenceRef: exchange.evidenceRef,
          evidenceSha256: exchange.evidenceSha256
        });
      }
    }
    for (const alternative of opponent.latentAlternatives || []) {
      features.push({
        actorRef: opponent.ref,
        field: 'latent_profile.' + alternative.id,
        value: null,
        knownness: alternative.kind === 'conditional_latest_exchange_profile'
          ? 'conditional_hypothesis' : 'unknown',
        evidenceClass: alternative.evidenceClass,
        temporalScope: alternative.temporalScope || 'current_profile_unresolved',
        evidenceRefs: alternative.evidenceRefs,
        profileValues: alternative.profileValues,
        missingEngineFields: alternative.missingEngineFields,
        probability: null,
        probabilityStatus: 'uncalibrated_not_assigned'
      });
    }
  }
  return {
    schema: FEATURE_SCHEMA,
    provider: { ...belief.provider },
    matchId: belief.matchId,
    decisionCursor: { ...belief.decisionCursor },
    decisionCursorSha256: belief.decisionCursorSha256,
    sourceEvidence: { ...belief.sourceEvidence },
    coverage: { ...belief.coverage },
    features,
    likelihoodsAssigned: false
  };
}

module.exports = {
  PROVIDER_ID,
  PROVIDER_VERSION,
  BELIEF_SCHEMA,
  FEATURE_SCHEMA,
  ENGINE_PROFILE_FIELDS,
  PRIVATE_UNOBSERVED_DIMENSIONS,
  buildOpponentRuntimeStateBelief,
  projectOpponentRuntimeStateFeatures,
  hashOpponentRuntimeStateValue: sha256
};
