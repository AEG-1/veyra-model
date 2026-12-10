
'use strict';

/**
 * R442 default action-envelope rules for the current-viewer native provider.
 *
 * This module derives only the fully specified Revive envelope from the
 * canonical skill book, captured effective token-cost reference, and native
 * support-transition invariants. It does not use spectator fields as rules.
 * Every other skill family remains explicitly unresolved until its fixed
 * transition and any genuinely state-dependent inputs are integrated.
 */
const { getSkill, classesForSkill, skillBook } = __require('src/core/skill_rules.js');

const SCHEMA = 'veyra.current_viewer_native_action_envelope_provider.r442.v1';
const REVIVE_EVIDENCE = Object.freeze({
  turnBonus: 'native support-action invariant: Revive executes with turnBonus=1',
  resourceTransition: 'R189 captured Heal/Revive contract: Revive has no advanced-resource transition',
  tokenTransition: 'canonical Revive cost reference is 10; no Revive token-gain rider is defined; token maximum is read from the current native actor state',
  expiryClock: 'captured Revive shield contract: one full turn, expiring on the recipient owner turn'
});

const { unresolved, hasTokenGainRule, exactNumericTokenLedgerSourceIssues } =
  __require("src/actions/current_viewer_action_envelope_shared_r445.js");

function createCurrentViewerActionEnvelopeProviderR442() {
  return function currentViewerActionEnvelopeProviderR442({ actor, skill, context = {} } = {}) {
    const binding = context.runtimeProviderCallbackBinding;
    if (!binding || binding.callbackKind !== 'actionEnvelopeProvider') {
      throw Object.assign(new Error('R442 action-envelope provider requires the exact engine-created callback binding'), {
        code: 'R442_ACTION_ENVELOPE_CALLBACK_BINDING_MISSING'
      });
    }

    if (!skill || skill.name !== 'Revive') {
      return unresolved(binding, ['nativeActionEnvelopeRuleNotIntegratedForSkill'],
        `${SCHEMA}: fixed Revive rule only; other skill families remain on their explicit state/rider-specific integration path`);
    }

    if (!actor || typeof actor !== 'object' || Array.isArray(actor)) {
      return unresolved(binding, ['nativeActorState'], `${SCHEMA}: current native actor state is required`);
    }
    const canonical = getSkill('Revive');
    const canonicalCost = canonical.cost;
    const skillRow = skillBook().skills?.Revive || null;
    const riderRow = canonical.riders || {};
    const inputs = [];
    if (skill.kind !== 'revive' || canonical.kind !== 'revive') inputs.push('canonicalReviveKind');
    if (!classesForSkill('Revive').includes(actor.class)) inputs.push('canonicalReviveClassMembership');
    if (canonicalCost !== 10 || skill.cost !== canonicalCost) {
      inputs.push('canonicalReviveTokenCostReference');
    }
    if (hasTokenGainRule(skillRow, riderRow)) inputs.push('ReviveTokenGainRule');
    inputs.push(...exactNumericTokenLedgerSourceIssues(actor, context));
    if (!Number.isSafeInteger(actor.tokens) || actor.tokens < 0) inputs.push('actor.tokens');
    if (!Number.isSafeInteger(actor.tokensMax) || actor.tokensMax <= 0
        || (Number.isSafeInteger(actor.tokens) && actor.tokens > actor.tokensMax)) {
      inputs.push('actor.tokensMax');
    }
    if (inputs.length) return unresolved(binding, inputs,
      `${SCHEMA}: Revive envelope is emitted only when the canonical kind, class membership, fixed cost evidence, no-token-gain rule and current token ledger validate`);

    return {
      decisionBinding: structuredClone(binding),
      turnBonus: 1,
      resourceTransition: null,
      tokenTransition: {
        cost: canonicalCost,
        gain: 0,
        max: actor.tokensMax,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      },
      expiryClock: 'recipient_owner_turn',
      hpRate: 0.10,
      shieldRate: 0.10,
      durationFullTurns: 1,
      evidence: { ...REVIVE_EVIDENCE }
    };
  };
}

module.exports = Object.freeze({ SCHEMA, createCurrentViewerActionEnvelopeProviderR442 });

