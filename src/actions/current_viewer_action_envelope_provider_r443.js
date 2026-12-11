
'use strict';

/**
 * R443 extends R442 with the captured Sanctified Breach support envelope.
 * The resource grant is deliberately bounded to R187's exact 5v5 Grace/Zeal,
 * 0/100 observation contract; it is not generalized to other modes/resources.
 */
const R442 = __require('src/actions/current_viewer_action_envelope_provider_r442.js');
const { getSkill, classesForSkill, skillBook } = __require('src/core/skill_rules.js');

const SCHEMA = 'veyra.current_viewer_native_action_envelope_provider.r443.v1';
const BREACH_RESOURCE_NAMES = Object.freeze(['Grace', 'Zeal']);
const BREACH_EVIDENCE = Object.freeze({
  turnBonus: 'native support-action cadence contract: Sanctified Breach executes with turnBonus=1',
  resourceTransition: 'R187: Sanctified Breach support action is followed by +25 advanced resource, before=0, after=25, max=100, only captured for exact 5v5 Grace/Zeal pairs',
  tokenTransition: 'canonical skill cost reference: Sanctified Breach costs 3 tokens; no token-gain rider is defined',
  partyBuff: 'native Sanctified Breach resolver: 10% party armor penetration for one full turn',
  expiryClock: 'native Sanctified Breach resolver and capture contract: recipient_owner_turn'
});


const { unresolved, hasTokenGainRule, isExactFiveVFive, exactNumericTokenLedgerSourceIssues } =
  __require("src/actions/current_viewer_action_envelope_shared_r445.js");

// Sanctified Breach is unsafe to refresh or stack while any living party
// member has an active or unknown prior grant. Require the complete typed
// empty ledger on every recipient; do not let Number(undefined), truthiness,
// inherited values or getters turn an unobserved state into an empty one.
function hasOwnTypedDataValue(unit, field, expectedType, expectedValue) {
  if (!unit || typeof unit !== 'object' || Array.isArray(unit)) return false;
  const descriptor = Object.getOwnPropertyDescriptor(unit, field);
  return !!descriptor
    && Object.prototype.hasOwnProperty.call(descriptor, 'value')
    && typeof descriptor.value === expectedType
    && Object.is(descriptor.value, expectedValue);
}

function hasExplicitEmptyPartyArmorPenState(unit) {
  return hasOwnTypedDataValue(unit, 'partyArmorPenTurns', 'number', 0)
    && hasOwnTypedDataValue(unit, 'partyArmorPenBuff', 'number', 0)
    && hasOwnTypedDataValue(unit, 'partyArmorPenApplierId', 'object', null)
    && hasOwnTypedDataValue(unit, 'partyArmorPenSkipNextOwnerEnd', 'boolean', false);
}

function createCurrentViewerActionEnvelopeProviderR443() {
  const prior = R442.createCurrentViewerActionEnvelopeProviderR442();
  return function currentViewerActionEnvelopeProviderR443(args = {}) {
    const { roster, actor, skill, targetSpec, context = {} } = args;
    const binding = context.runtimeProviderCallbackBinding;
    if (!binding || binding.callbackKind !== 'actionEnvelopeProvider') {
      throw Object.assign(new Error('R443 action-envelope provider requires the exact engine-created callback binding'), {
        code: 'R443_ACTION_ENVELOPE_CALLBACK_BINDING_MISSING'
      });
    }
    if (!skill || skill.name !== 'Sanctified Breach') return prior(args);

    const canonical = getSkill('Sanctified Breach');
    const canonicalCost = canonical.cost;
    const skillRow = skillBook().skills?.['Sanctified Breach'] || null;
    const riderRow = canonical.riders || {};
    const inputs = [];
    if (skill.kind !== 'support' || canonical.kind !== 'support') inputs.push('canonicalSanctifiedBreachKind');
    if (!actor || typeof actor !== 'object' || Array.isArray(actor)) inputs.push('nativeActorState');
    if (actor && !classesForSkill('Sanctified Breach').includes(actor.class)) inputs.push('canonicalSanctifiedBreachClassMembership');
    if (canonicalCost !== 3 || skill.cost !== canonicalCost) {
      inputs.push('canonicalSanctifiedBreachTokenCostReference');
    }
    if (hasTokenGainRule(skillRow, riderRow)) inputs.push('SanctifiedBreachTokenGainRule');
    inputs.push(...exactNumericTokenLedgerSourceIssues(actor, context));
    if (!actor || !Number.isSafeInteger(actor.tokens) || actor.tokens < 0) inputs.push('actor.tokens');
    if (!actor || !Number.isSafeInteger(actor.tokensMax) || actor.tokensMax <= 0
        || (actor && Number.isSafeInteger(actor.tokens) && actor.tokens > actor.tokensMax)) inputs.push('actor.tokensMax');

    // The R187 post-action resource grant is not generalized beyond its
    // directly observed 5v5 / Grace-or-Zeal / 0-of-100 scope.
    if (context.mode !== 'team' || !isExactFiveVFive(roster)) inputs.push('R187ExactFiveVFiveScope');
    if (!actor || !BREACH_RESOURCE_NAMES.includes(actor.advancedResourceName)) inputs.push('R187AdvancedResourceName');
    if (!actor || actor.resource !== 0 || actor.resourceMax !== 100) inputs.push('R187ZeroOfOneHundredResourceState');

    const recipients = Array.isArray(roster) && actor
      ? roster.filter(unit => String(unit.side) === String(actor.side) && unit.alive === true && Number(unit.hp) > 0)
      : [];
    if (!recipients.length || recipients.length !== 5) inputs.push('completeLivingPartyRecipientSet');
    if (!recipients.some(unit => String(unit.id) === String(actor?.id))) inputs.push('livingPartyCasterMembership');
    if (!targetSpec || targetSpec.targetId != null || !Array.isArray(targetSpec.targetIds)
        || targetSpec.targetIds.length !== 0 || targetSpec.targetCount !== recipients.length) {
      inputs.push('partyRecipientTargetBinding');
    }
    if (recipients.some(unit => !hasExplicitEmptyPartyArmorPenState(unit))) {
      inputs.push('partyArmorPenRefreshOrStackingState');
    }

    if (inputs.length) return unresolved(binding, inputs,
      `${SCHEMA}: emits only the exact canonical support envelope plus the R187 five-recipient, 5v5 Grace/Zeal 0/100 resource grant`);

    return {
      decisionBinding: structuredClone(binding),
      turnBonus: 1,
      resourceTransition: {
        gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true
      },
      tokenTransition: {
        cost: canonicalCost,
        gain: 0,
        max: actor.tokensMax,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      },
      buffRate: 0.10,
      durationFullTurns: 1,
      expiryClock: 'recipient_owner_turn',
      evidence: { ...BREACH_EVIDENCE }
    };
  };
}

module.exports = Object.freeze({ SCHEMA, createCurrentViewerActionEnvelopeProviderR443 });

