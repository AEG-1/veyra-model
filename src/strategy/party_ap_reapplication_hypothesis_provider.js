'use strict';

const LiveHypothesis = __require("src/strategy/live_hypothesis_decision.js");

const PARTY_AP_REAPPLICATION_POLICIES = Object.freeze([
  'reject_reapplication',
  'refresh_preserve_source',
  'replace_latest',
  'additive_refresh_latest'
]);
const PARTY_AP_BASELINE_SOURCE_PATHS = Object.freeze([
  'currentRoster.actor.id',
  'currentRoster.actor.side',
  'currentRoster.sameSideLivingRecipients[*].id',
  'currentRoster.sameSideLivingRecipients[*].side',
  'currentRoster.sameSideLivingRecipients[*].alive',
  'currentRoster.sameSideLivingRecipients[*].hp',
  'currentRoster.sameSideLivingRecipients[*].armorPenBuff',
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenBuff',
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenTurns',
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenApplierId',
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenSkipNextOwnerEnd',
  'currentRoster.sameSideLivingRecipients[*].sourceFieldStates.armorPenBuff',
  'currentRoster.sameSideLivingRecipients[*].sourceFieldStates.partyArmorPenBuff',
  'currentRoster.sameSideLivingRecipients[*].sourceFieldStates.partyArmorPenTurns',
  'currentRoster.sameSideLivingRecipients[*].sourceFieldStates.partyArmorPenApplierId',
  'currentRoster.sameSideLivingRecipients[*].sourceFieldStates.partyArmorPenSkipNextOwnerEnd'
]);

function ownDataValue(record, key, label) {
  if (!record || typeof record !== 'object') {
    throw new TypeError(label + ' must be an object');
  }
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch (_reflectionError) {
    throw new TypeError(label + '.' + key + ' descriptor inspection failed');
  }
  if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    throw new TypeError(label + '.' + key + ' must be an own data property');
  }
  return descriptor.value;
}

function readPartyApSourceLedger(unit, unitId) {
  const ledgerDescriptor = Object.getOwnPropertyDescriptor(unit, 'sourceFieldStates');
  if (!ledgerDescriptor || !Object.prototype.hasOwnProperty.call(ledgerDescriptor, 'value')) {
    throw new TypeError('Party AP source-field ledger is missing or accessor-backed for ' + unitId);
  }
  const ledger = ledgerDescriptor.value;
  if (!ledger || typeof ledger !== 'object' || Array.isArray(ledger)) {
    throw new TypeError('Party AP source-field ledger is malformed for ' + unitId);
  }
  const expected = {
    armorPenBuff: ['number_zero', 'number_positive'],
    partyArmorPenBuff: ['number_zero', 'number_positive'],
    partyArmorPenTurns: ['number_zero', 'number_positive'],
    partyArmorPenApplierId: ['null', 'nonempty_string'],
    partyArmorPenSkipNextOwnerEnd: ['boolean_true', 'boolean_false']
  };
  const result = Object.create(null);
  for (const [field, states] of Object.entries(expected)) {
    const valueDescriptor = Object.getOwnPropertyDescriptor(unit, field);
    const stateDescriptor = Object.getOwnPropertyDescriptor(ledger, field);
    if (!valueDescriptor || !Object.prototype.hasOwnProperty.call(valueDescriptor, 'value')
        || !stateDescriptor || !Object.prototype.hasOwnProperty.call(stateDescriptor, 'value')
        || !states.includes(stateDescriptor.value)) {
      throw new TypeError('Party AP ' + field + ' requires a source-bound own-data value and classification for ' + unitId);
    }
    const value = valueDescriptor.value;
    const state = stateDescriptor.value;
    const consistent = field === 'partyArmorPenApplierId'
      ? (state === 'null' ? value === null : typeof value === 'string' && value.trim() !== '')
      : field === 'partyArmorPenSkipNextOwnerEnd'
        ? (state === 'boolean_true' ? value === true : value === false)
        : state === 'number_zero'
          ? typeof value === 'number' && value === 0
          : typeof value === 'number' && Number.isFinite(value) && value > 0;
    if (!consistent) {
      throw new TypeError('Party AP ' + field + ' source classification conflicts with its value for ' + unitId);
    }
    result[field] = value;
  }
  return result;
}

function validateReapplicationBaseline(baselineState, actorId) {
  if (!Array.isArray(baselineState)) {
    throw new TypeError('Party AP reapplication requires a nonempty baseline roster');
  }
  const length = ownDataValue(baselineState, 'length', 'baseline roster');
  if (!Number.isSafeInteger(length) || length < 1) {
    throw new TypeError('Party AP reapplication requires a nonempty baseline roster');
  }
  const ids = new Set();
  const records = [];
  const recordsById = new Map();
  for (let index = 0; index < length; index += 1) {
    const unit = ownDataValue(baselineState, String(index), 'baseline roster');
    const id = ownDataValue(unit, 'id', 'baseline unit');
    if (typeof id !== 'string' || !id.trim() || ids.has(id)) {
      throw new TypeError('Party AP reapplication baseline requires unique nonempty string unit ids');
    }
    ids.add(id);
    const side = ownDataValue(unit, 'side', 'baseline unit');
    if (side !== 'ally' && side !== 'enemy') {
      throw new TypeError('Party AP reapplication baseline unit side must be canonical ally or enemy');
    }
    const alive = ownDataValue(unit, 'alive', 'baseline unit');
    const hp = ownDataValue(unit, 'hp', 'baseline unit');
    if (typeof alive !== 'boolean' || typeof hp !== 'number'
        || !Number.isFinite(hp) || hp < 0) {
      throw new TypeError('Party AP reapplication baseline unit life state is malformed for ' + id);
    }
    const row = { unit, id, side, alive, hp };
    records.push(row);
    recordsById.set(id, row);
  }
  if (typeof actorId !== 'string' || !actorId.trim()) {
    throw new TypeError('Party AP reapplication actor id must be a nonempty string');
  }
  const actor = records.find(row => row.id === actorId);
  if (!actor || actor.alive !== true || actor.hp <= 0) {
    throw new TypeError('Party AP reapplication actor must be a living baseline combatant');
  }
  const recipients = records.filter(row =>
    row.side === actor.side && row.alive === true && row.hp > 0
  );
  if (recipients.length !== 5) {
    const error = new TypeError('R187 Party AP reapplication hypotheses require exactly five living same-side recipients');
    error.code = 'PARTY_AP_HYPOTHESIS_RECIPIENT_SET_UNSUPPORTED';
    throw error;
  }
  let activeRecipients = 0;
  for (const row of recipients) {
    const partyState = readPartyApSourceLedger(row.unit, row.id);
    const armorPenBuff = partyState.armorPenBuff;
    const partyBuff = partyState.partyArmorPenBuff;
    const turns = partyState.partyArmorPenTurns;
    const applierId = partyState.partyArmorPenApplierId;
    const skip = partyState.partyArmorPenSkipNextOwnerEnd;
    if (!Number.isFinite(armorPenBuff) || armorPenBuff < 0
        || !Number.isFinite(partyBuff) || partyBuff < 0 || partyBuff > armorPenBuff
        || !Number.isSafeInteger(turns) || turns < 0
        || !(applierId === null || (typeof applierId === 'string' && applierId.trim() !== ''))
        || typeof skip !== 'boolean') {
      throw new TypeError('Party AP reapplication baseline recipient state is malformed for ' + row.id);
    }
    const active = turns > 0 || partyBuff > 0 || skip === true;
    if (active) {
      const applier = typeof applierId === 'string' ? recordsById.get(applierId) : null;
      if (turns < 1 || partyBuff <= 0 || !applier || applier.side !== actor.side) {
        throw new TypeError(
          'Active Party AP recipient requires a positive buff/owner-turn clock and a known same-side applier for ' + row.id
        );
      }
      if (skip === true && applierId !== row.id) {
        throw new TypeError('Party AP owner-end skip latch must belong to its applier recipient ' + row.id);
      }
      activeRecipients += 1;
    } else if (applierId !== null) {
      throw new TypeError('Inactive Party AP recipient must have an empty applier ledger for ' + row.id);
    }
  }
  if (activeRecipients === 0) {
    const error = new TypeError('Party AP reapplication hypotheses require at least one explicitly active recipient');
    error.code = 'PARTY_AP_HYPOTHESIS_NO_ACTIVE_RECIPIENT';
    throw error;
  }
  return {
    actorId,
    recipientIds: recipients.map(row => row.id),
    activeRecipientCount: activeRecipients
  };
}

function buildPartyApReapplicationHypothesisGroup({ evidenceRef } = {}) {
  if (typeof evidenceRef !== 'string' || !evidenceRef.trim()) {
    throw new TypeError('Party AP hypothesis requires a current roster evidence reference');
  }
  const evidenceRefs = [evidenceRef.trim()];
  return {
    id: 'party-ap-reapplication-policy',
    rationale: 'The current source snapshot binds the complete Party AP recipient ledger, but does not establish repeated-cast stacking, refresh or applier-expiry behavior. These unweighted simulator alternatives keep the recipient set fixed.',
    evidenceRefs,
    options: [
      {
        id: 'reject-reapplication',
        assumption: 'Reject the repeated Party AP effect application; preserve every recipient amount, applier and owner-turn clock. The candidate identity is unchanged and the action-level transitions remain those of the supplied legal action.',
        evidenceClass: 'simulator_assumption',
        patches: [],
        engineAssumptions: { partyApReapplicationPolicy: 'reject_reapplication' }
      },
      {
        id: 'refresh-preserve-source',
        assumption: 'Keep each active recipient amount and its original applier/skip latch, but restart the aggregate recipient-owner-turn clock for the latest application.',
        evidenceClass: 'simulator_assumption',
        patches: [],
        engineAssumptions: { partyApReapplicationPolicy: 'refresh_preserve_source' }
      },
      {
        id: 'replace-latest',
        assumption: 'Replace each active recipient Party AP contribution with the latest 10% application and reset its recipient-owner-turn clock/applier to the latest caster.',
        evidenceClass: 'simulator_assumption',
        patches: [],
        engineAssumptions: { partyApReapplicationPolicy: 'replace_latest' }
      },
      {
        id: 'additive-refresh-latest',
        assumption: 'Add the latest 10% contribution to the existing Party AP amount, then treat the sum as one aggregate contribution whose recipient-owner-turn clock/applier is reset to the latest caster.',
        evidenceClass: 'simulator_assumption',
        patches: [],
        engineAssumptions: { partyApReapplicationPolicy: 'additive_refresh_latest' }
      }
    ]
  };
}

function buildPartyApReapplicationHypothesisSet({
  matchId,
  turnNo,
  actorId,
  baselineState,
  sourceCursor,
  hypothesisGroups = [],
  unmodeledMechanics = [],
  maxScenarioCount = 64
}) {
  validateReapplicationBaseline(baselineState, actorId);
  if (!Array.isArray(hypothesisGroups) || !Array.isArray(unmodeledMechanics)) {
    throw new TypeError('Party AP reapplication hypothesis inputs must be arrays');
  }
  return LiveHypothesis.buildLiveHypothesisSet({
    matchId,
    turnNo,
    actorId,
    baselineState,
    sourceCursor,
    hypothesisGroups: [...hypothesisGroups, buildPartyApReapplicationHypothesisGroup({
      evidenceRef: 'live-response:' + String(matchId) + ':turn:' + String(turnNo) + ':roster'
    })],
    unmodeledMechanics,
    maxScenarioCount
  });
}


module.exports = {
  PARTY_AP_BASELINE_SOURCE_PATHS,
  PARTY_AP_REAPPLICATION_POLICIES,
  buildPartyApReapplicationHypothesisGroup,
  buildPartyApReapplicationHypothesisSet,
  validateReapplicationBaseline
};
