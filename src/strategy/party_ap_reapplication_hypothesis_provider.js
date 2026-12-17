'use strict';

const LiveHypothesis = __require("src/strategy/live_hypothesis_decision.js");
const { partyArmorPenetration } = __require("src/core/effects.js");

const PARTY_AP_REAPPLICATION_POLICIES = Object.freeze([
  'reject_reapplication',
  'refresh_preserve_source',
  'replace_latest',
  'additive_refresh_latest'
]);
const PARTY_AP_EVIDENCE_REFS = Object.freeze([
  'data/nonultimate_advanced_resource_readiness_rules_research187.json'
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
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenSkipNextOwnerEnd'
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
    const armorPenBuff = ownDataValue(row.unit, 'armorPenBuff', 'recipient ' + row.id);
    const partyBuff = ownDataValue(row.unit, 'partyArmorPenBuff', 'recipient ' + row.id);
    const turns = ownDataValue(row.unit, 'partyArmorPenTurns', 'recipient ' + row.id);
    const applierId = ownDataValue(row.unit, 'partyArmorPenApplierId', 'recipient ' + row.id);
    const skip = ownDataValue(row.unit, 'partyArmorPenSkipNextOwnerEnd', 'recipient ' + row.id);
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

function buildPartyApReapplicationHypothesisGroup() {
  return {
    id: 'party-ap-reapplication-policy',
    rationale: 'R187 confirms only the first Sanctified Breach application. Reapplication amount and source-clock semantics are unobserved; these unweighted simulator alternatives keep the recipient set fixed.',
    evidenceRefs: [...PARTY_AP_EVIDENCE_REFS],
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
    hypothesisGroups: [...hypothesisGroups, buildPartyApReapplicationHypothesisGroup()],
    unmodeledMechanics,
    maxScenarioCount
  });
}

function createPartyApReapplicationActionResolver(scenario) {
  const expectedPolicy = LiveHypothesis.resolveTrustedHypothesisScenarioPartyApReapplicationPolicy(scenario);
  if (!PARTY_AP_REAPPLICATION_POLICIES.includes(expectedPolicy)) {
    throw new TypeError('Party AP hypothesis resolver requires an exact scorer-issued reapplication scenario');
  }
  return function resolvePartyApReapplication(input) {
    if (!input || typeof input !== 'object'
        || input.partyApReapplicationPolicy !== expectedPolicy) {
      throw new TypeError('Party AP hypothesis resolver received a missing or mismatched trusted policy');
    }
    const state = input.state;
    const actor = input.actor;
    const action = input.action;
    if (!Array.isArray(state) || !actor || !action
        || !action.skill || action.skill.name !== 'Sanctified Breach'
        || action.skill.kind !== 'support') {
      throw new TypeError('Party AP hypothesis resolver requires the supplied Sanctified Breach support candidate');
    }
    const actorId = ownDataValue(actor, 'id', 'Sanctified Breach actor');
    if (typeof actorId !== 'string' || !actorId.trim()) {
      throw new TypeError('Sanctified Breach actor id must be a nonempty string');
    }
    const actionActorId = ownDataValue(action, 'actorId', 'Sanctified Breach candidate');
    if (typeof actionActorId !== 'string' || actionActorId !== actorId) {
      const error = new TypeError('Sanctified Breach candidate actorId must exactly match its resolver actor');
      error.code = 'PARTY_AP_HYPOTHESIS_ACTION_ACTOR_MISMATCH';
      throw error;
    }
    const side = ownDataValue(actor, 'side', 'Sanctified Breach actor');
    if (side !== 'ally' && side !== 'enemy') {
      throw new TypeError('Sanctified Breach actor side must be canonical ally or enemy');
    }
    const alive = ownDataValue(actor, 'alive', 'Sanctified Breach actor');
    if (alive !== true) throw new TypeError('Sanctified Breach hypothesis actor must be alive');
    const stateLength = ownDataValue(state, 'length', 'Sanctified Breach hypothesis roster');
    if (!Number.isSafeInteger(stateLength) || stateLength < 1) {
      throw new TypeError('Sanctified Breach hypothesis roster must be nonempty');
    }
    const recipients = [];
    for (let index = 0; index < stateLength; index += 1) {
      const unit = ownDataValue(state, String(index), 'Sanctified Breach hypothesis roster');
      const unitSide = ownDataValue(unit, 'side', 'hypothesis combatant');
      if (unitSide !== 'ally' && unitSide !== 'enemy') {
        throw new TypeError('Sanctified Breach hypothesis combatant side must be canonical ally or enemy');
      }
      const unitAlive = ownDataValue(unit, 'alive', 'hypothesis combatant');
      const hp = ownDataValue(unit, 'hp', 'hypothesis combatant');
      if (typeof unitAlive !== 'boolean' || typeof hp !== 'number' || !Number.isFinite(hp) || hp < 0) {
        throw new TypeError('Sanctified Breach hypothesis combatant life state is malformed');
      }
      if (unitSide === side && unitAlive === true && hp > 0) recipients.push(unit);
    }
    const actorRecipient = recipients.find(unit =>
      ownDataValue(unit, 'id', 'recipient') === actorId);
    if (recipients.length !== 5 || !actorRecipient) {
      throw new TypeError('Sanctified Breach hypothesis recipient partition must be five living same-side combatants including its actor');
    }
    if (actorRecipient !== actor) {
      const error = new TypeError('Sanctified Breach resolver actor must be the exact actor object in its supplied state');
      error.code = 'PARTY_AP_HYPOTHESIS_ACTOR_STATE_IDENTITY_MISMATCH';
      throw error;
    }
    if (action.targetId != null || !Array.isArray(action.targetIds) || action.targetIds.length !== 0
        || action.targetCount !== 5) {
      throw new TypeError('Sanctified Breach hypothesis candidate must retain its un-targeted five-recipient partition');
    }
    if (action.skill.cost !== 3) {
      throw new TypeError('Sanctified Breach hypothesis candidate must retain its source-bound three-token cost');
    }
    const tokenTransition = action.tokenTransition;
    const actorTokensMax = ownDataValue(actor, 'tokensMax', 'Sanctified Breach actor');
    if (!tokenTransition || typeof tokenTransition !== 'object'
        || ownDataValue(tokenTransition, 'cost', 'token transition') !== 3
        || ownDataValue(tokenTransition, 'gain', 'token transition') !== 0
        || !Number.isFinite(actorTokensMax) || actorTokensMax <= 0
        || ownDataValue(tokenTransition, 'max', 'token transition') !== actorTokensMax
        || ownDataValue(tokenTransition, 'costPhase', 'token transition') !== 'before_action'
        || ownDataValue(tokenTransition, 'gainPhase', 'token transition') !== 'after_action'
        || ownDataValue(tokenTransition, 'gainOnlyIfActorAlive', 'token transition') !== true) {
      throw new TypeError('Sanctified Breach hypothesis requires the R187 three-token before-action transition and actor ledger maximum');
    }
    const transition = action.resourceTransition;
    if (!transition || typeof transition !== 'object'
        || ownDataValue(transition, 'gain', 'resource transition') !== 25
        || ownDataValue(transition, 'max', 'resource transition') !== 100
        || ownDataValue(transition, 'consumeAtMax', 'resource transition') !== false
        || ownDataValue(transition, 'gainOnlyIfAlive', 'resource transition') !== true) {
      throw new TypeError('Sanctified Breach hypothesis requires the R187 +25/100 resource transition');
    }
    const resourceDescriptor = Object.getOwnPropertyDescriptor(actor, 'resource');
    const resourceMax = ownDataValue(actor, 'resourceMax', 'Sanctified Breach actor');
    if (!resourceDescriptor || !Object.prototype.hasOwnProperty.call(resourceDescriptor, 'value')
        || resourceDescriptor.writable !== true || !Number.isFinite(resourceDescriptor.value)
        || resourceDescriptor.value < 0 || resourceMax !== 100 || resourceDescriptor.value > resourceMax) {
      throw new TypeError('Sanctified Breach actor resource must be a writable own value within the R187 100-point cap');
    }
    const nextResource = Math.min(resourceMax, resourceDescriptor.value + 25);
    let effectResult = null;
    let rejected = false;
    try {
      effectResult = partyArmorPenetration(recipients, 0.10, 1, {
        appliedById: actorId,
        hypothesisScenario: scenario
      });
    } catch (error) {
      if (expectedPolicy !== 'reject_reapplication'
          || !error || error.code !== 'STRATEGY_PARTY_AP_STACKING_UNRESOLVED') throw error;
      rejected = true;
    }
    actor.resource = nextResource;
    return {
      afterState: state,
      events: [{
        type: 'sanctified_breach_party_ap_reapplication_hypothesis',
        policy: expectedPolicy,
        effectDisposition: rejected ? 'reapplication_rejected' : 'reapplication_applied',
        effectResult
      }],
      uncertainty: rejected ? [{
        code: 'PARTY_AP_REAPPLICATION_REJECTED_HYPOTHESIS',
        disposition: 'effect_only_rejected_action_level_transition_preserved'
      }] : []
    };
  };
}

module.exports = {
  PARTY_AP_BASELINE_SOURCE_PATHS,
  PARTY_AP_REAPPLICATION_POLICIES,
  buildPartyApReapplicationHypothesisGroup,
  buildPartyApReapplicationHypothesisSet,
  createPartyApReapplicationActionResolver,
  validateReapplicationBaseline
};
