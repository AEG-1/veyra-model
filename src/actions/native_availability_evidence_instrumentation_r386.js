
'use strict';

/**
 * R386 same-response availability trace instrumentation.
 *
 * This module records the field-presence contract for every current-viewer
 * me.skills descriptor in the exact parsed state response used by R349/R347.
 * It stores hashes and field names/presence, not descriptor values. The hash
 * is explicitly a canonical-JSON digest of the parsed response; it is not
 * mislabeled as a hash of unavailable raw HTTP bytes.
 *
 * Availability callbacks are observed without changing their return value,
 * thrown error, arguments, provider identity, or decision behavior.
 */

const crypto = require('node:crypto');

const COOLDOWN_FIELDS = Object.freeze(['cooldownRemaining', 'cooldown_remaining']);
const CHARGE_FIELDS = Object.freeze(['chargesRemaining', 'charges_remaining']);
const RESOURCE_COST_FIELDS = Object.freeze(['resource_cost', 'resCost', 'resourceCost']);
const REQUIRE_FULL_FIELDS = Object.freeze(['requires_full_resource', 'full', 'requiresFullResource']);
const RESOURCE_CURRENT_FIELDS = Object.freeze(['resource', 'advancedResource', 'advanced_resource']);
const RESOURCE_MAX_FIELDS = Object.freeze(['resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max']);
const MAX_TRACE_RECORDS = 4000;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stableJson(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `[${value.map(item => item === undefined ? 'null' : stableJson(item)).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  const encoded = JSON.stringify(value);
  return encoded === undefined ? 'null' : encoded;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function presentFields(record, fields) {
  if (!isRecord(record)) return [];
  return fields.filter(field => Object.prototype.hasOwnProperty.call(record, field));
}

function safeInteger(value) {
  return value !== undefined && value !== null && value !== '' && Number.isSafeInteger(Number(value))
    ? Number(value) : null;
}

function firstText(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim()) return String(value);
  }
  return null;
}

function createAvailabilityEvidenceTraceStoreR386({ maxRecords = MAX_TRACE_RECORDS } = {}) {
  if (!Number.isSafeInteger(maxRecords) || maxRecords < 1 || maxRecords > 50000) {
    throw new RangeError('R386 trace maxRecords must be an integer in [1,50000]');
  }
  const records = [];
  let sequence = 0;
  let droppedRecords = 0;

  function append(record) {
    records.push(record);
    if (records.length > maxRecords) {
      const overflow = records.length - maxRecords;
      records.splice(0, overflow);
      droppedRecords += overflow;
    }
  }

  function captureResponse(payload, poll = {}) {
    if (!isRecord(payload)) {
      return Object.freeze({ captured: false, reason: 'response_payload_not_object', descriptorCount: 0, payloadCanonicalSha256: null });
    }
    const payloadCanonicalSha256 = sha256(stableJson(payload));
    const responseSequence = safeInteger(poll.sequence);
    const matchId = firstText(
      payload.season_match?.id, payload.match_id, payload.match?.match_id, poll.responseMatchId
    );
    const turnNoRaw = payload.match?.turn_no ?? poll.responseTurnNo;
    const lastLogIdRaw = payload.last_log_id ?? poll.responseLastLogId;
    const actorBattleKey = firstText(payload.turn?.key, payload.turn?.battle_key, payload.turn?.battleKey);
    const actorSide = firstText(payload.turn?.side);
    const me = isRecord(payload.me) ? payload.me : {};
    const skills = Array.isArray(me.skills) ? me.skills : [];
    const responseId = `r386:${++sequence}:${payloadCanonicalSha256.slice(0, 20)}`;
    const response = {
      schema: 'veyra.r386.availability_response_trace.v1',
      responseId,
      source: 'same-response parsed pvp_battle_state payload passed through R249/R349 unchanged',
      responseCanonicalization: 'UTF-8 stable-key-order JSON serialization of parsed response object',
      rawHttpBytesAvailable: false,
      payloadCanonicalSha256,
      poll: {
        sequence: responseSequence,
        requestedMatchId: firstText(poll.requestedMatchId),
        requestedSinceLogId: safeInteger(poll.requestedSinceLogId)
      },
      matchId,
      turnNo: safeInteger(turnNoRaw),
      lastLogId: safeInteger(lastLogIdRaw),
      actorBattleKey,
      actorSide,
      viewerUserId: firstText(me.user_id, me.userId),
      descriptorCount: skills.length,
      descriptors: []
    };

    for (let index = 0; index < skills.length; index += 1) {
      const descriptor = isRecord(skills[index]) ? skills[index] : {};
      const descriptorId = firstText(descriptor.id, descriptor.skill_id, descriptor.skillId);
      const descriptorName = firstText(descriptor.name, descriptor.skill_name, descriptor.skillName);
      const fieldNames = Object.keys(descriptor).sort();
      const descriptorRecord = {
        schema: 'veyra.r386.availability_descriptor_trace.v1',
        responseId,
        payloadCanonicalSha256,
        matchId,
        turnNo: response.turnNo,
        lastLogId: response.lastLogId,
        actorBattleKey,
        actorSide,
        viewerUserId: response.viewerUserId,
        descriptorIndex: index,
        descriptorId,
        skillName: descriptorName,
        descriptorIsObject: isRecord(skills[index]),
        descriptorFieldNames: fieldNames,
        fieldPresence: {
          cooldown: presentFields(descriptor, COOLDOWN_FIELDS),
          charges: presentFields(descriptor, CHARGE_FIELDS),
          resourceCost: presentFields(descriptor, RESOURCE_COST_FIELDS),
          requiresFullResource: presentFields(descriptor, REQUIRE_FULL_FIELDS),
          available: Object.prototype.hasOwnProperty.call(descriptor, 'available'),
          modeAllowlist: presentFields(descriptor, ['allowed_modes', 'modes']),
          actorResourceCurrentInMe: presentFields(me, RESOURCE_CURRENT_FIELDS),
          actorResourceMaximumInMe: presentFields(me, RESOURCE_MAX_FIELDS)
        },
        assessmentCount: 0,
        assessments: []
      };
      response.descriptors.push(descriptorRecord);
      append(descriptorRecord);
    }
    append(response);
    return Object.freeze({
      captured: true,
      responseId,
      payloadCanonicalSha256,
      descriptorCount: skills.length,
      actorBattleKey,
      actorSide,
      lastLogId: response.lastLogId
    });
  }

  function recordAssessment(request, outcome) {
    const context = isRecord(request?.context) ? request.context : {};
    const payload = context.gameClientState;
    if (!isRecord(payload)) return Object.freeze({ linked: false, reason: 'same_response_payload_missing' });
    const payloadCanonicalSha256 = sha256(stableJson(payload));
    const actorId = firstText(request?.actor?.id);
    const skillName = firstText(request?.skill?.name);
    const callback = isRecord(context.runtimeProviderCallbackBinding)
      ? context.runtimeProviderCallbackBinding : null;
    const matchingResponse = [...records].reverse().find(row => row?.schema === 'veyra.r386.availability_response_trace.v1'
      && row.payloadCanonicalSha256 === payloadCanonicalSha256
      && String(row.actorBattleKey ?? '') === String(context.gameClientActorBattleKey ?? actorId ?? ''));
    const candidates = matchingResponse
      ? records.filter(row => row?.schema === 'veyra.r386.availability_descriptor_trace.v1'
          && row.responseId === matchingResponse.responseId
          && String(row.skillName ?? '') === String(skillName ?? ''))
      : [];
    const descriptor = candidates.length === 1 ? candidates[0] : null;
    const assessment = {
      recordedAtSequence: ++sequence,
      actorId,
      skillName,
      linked: Boolean(descriptor),
      descriptorMatchCount: candidates.length,
      decisionBinding: callback ? {
        decisionKey: callback.decisionKey ?? null,
        decisionStateSha256: callback.decisionStateSha256 ?? null,
        invocation: callback.invocation ?? null,
        providerId: callback.providerId ?? null,
        providerConfigSha256: callback.providerConfigSha256 ?? null,
        callbackKind: callback.callbackKind ?? null,
        callbackInvocation: callback.callbackInvocation ?? null,
        requestSha256: callback.requestSha256 ?? null
      } : null,
      outcome: outcome?.error ? {
        type: 'provider_error',
        errorName: String(outcome.error.name || 'Error'),
        errorCode: outcome.error.code == null ? null : String(outcome.error.code),
        errorMessage: String(outcome.error.message || outcome.error)
      } : {
        type: 'provider_result',
        status: outcome?.result?.status ?? null,
        gates: isRecord(outcome?.result?.gates)
          ? Object.fromEntries(Object.entries(outcome.result.gates).map(([name, gate]) => [name, gate?.status ?? null]))
          : null
      }
    };
    if (descriptor) {
      descriptor.assessmentCount += 1;
      descriptor.assessments.push(assessment);
      return Object.freeze({ linked: true, responseId: descriptor.responseId, descriptorId: descriptor.descriptorId, skillName });
    }
    append({
      schema: 'veyra.r386.unlinked_availability_assessment.v1',
      payloadCanonicalSha256,
      actorId,
      skillName,
      assessment,
      reason: candidates.length > 1 ? 'descriptor_name_not_unique' : matchingResponse ? 'descriptor_not_found' : 'response_not_captured'
    });
    return Object.freeze({ linked: false, reason: candidates.length > 1 ? 'descriptor_name_not_unique' : matchingResponse ? 'descriptor_not_found' : 'response_not_captured' });
  }

  return Object.freeze({
    captureResponse,
    recordAssessment,
    snapshot() {
      return Object.freeze({
        schema: 'veyra.r386.availability_evidence_trace_snapshot.v1',
        recordCount: records.length,
        responseCount: records.filter(row => row?.schema === 'veyra.r386.availability_response_trace.v1').length,
        descriptorCount: records.filter(row => row?.schema === 'veyra.r386.availability_descriptor_trace.v1').length,
        unlinkedAssessmentCount: records.filter(row => row?.schema === 'veyra.r386.unlinked_availability_assessment.v1').length,
        droppedRecordCount: droppedRecords,
        records: structuredClone(records)
      });
    },
    clear() {
      const removed = records.length;
      records.length = 0;
      droppedRecords = 0;
      return Object.freeze({ cleared: removed, nextSequence: sequence + 1 });
    }
  });
}

function createInstrumentedAvailabilityProviderR386({ provider, traceStore } = {}) {
  if (typeof provider !== 'function') throw new TypeError('R386 availability instrumentation requires a base provider function');
  if (!traceStore || typeof traceStore.recordAssessment !== 'function') {
    throw new TypeError('R386 availability instrumentation requires a trace store');
  }
  const wrapped = function availabilityProviderWithR386EvidenceTrace(request) {
    let result;
    try {
      result = provider(request);
    } catch (error) {
      try { traceStore.recordAssessment(request, { error }); } catch (_) { /* telemetry never changes provider behavior */ }
      throw error;
    }
    try { traceStore.recordAssessment(request, { result }); } catch (_) { /* telemetry never changes provider behavior */ }
    return result;
  };
  for (const key of Reflect.ownKeys(provider)) {
    if (key === 'length' || key === 'name' || key === 'prototype') continue;
    try { Object.defineProperty(wrapped, key, Object.getOwnPropertyDescriptor(provider, key)); }
    catch (_) { /* preserve every configurable provider property possible */ }
  }
  Object.defineProperty(wrapped, 'name', { value: provider.name || 'availabilityProviderWithR386EvidenceTrace' });
  return wrapped;
}

module.exports = Object.freeze({
  stableJson,
  createAvailabilityEvidenceTraceStoreR386,
  createInstrumentedAvailabilityProviderR386
});
