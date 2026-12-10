
'use strict';

/** Shared, side-effect-free contracts for the current-viewer action adapters. */
function unresolved(binding, inputs, evidence) {
  return {
    decisionBinding: structuredClone(binding),
    status: 'unresolved',
    reasonCode: 'action_envelope_input_unknown',
    unresolvedInputs: [...new Set(inputs)].sort(),
    evidence
  };
}

function hasTokenGainRule(skillRow, riderRow) {
  const keys = [
    'tokenGain', 'token_gain', 'freeTokenProc', 'free_token_proc',
    'freeTokenChance', 'free_token_chance',
    'tokenRefund', 'token_refund', 'tokenReward', 'token_reward'
  ];
  return keys.some(key => Object.prototype.hasOwnProperty.call(skillRow || {}, key)
    || Object.prototype.hasOwnProperty.call(riderRow || {}, key));
}

function exactNumericTokenLedgerSourceIssues(actor, context = {}) {
  if (!actor || typeof actor !== 'object' || Array.isArray(actor)) return [];

  // Offline self-play owns its numeric token ledger inside the simulator; it
  // does not receive a parsed browser JSON row. Permit that distinct source
  // only when the Engine callback is bound to the exact R501 offline provider.
  // The current-viewer provider has a different provider identity and must
  // continue to prove same-response JSON-number provenance.
  const decisionBinding = context.runtimeDecisionBinding;
  const callbackBinding = context.runtimeProviderCallbackBinding;
  const boundOfflineSelfPlay = !!decisionBinding && !!callbackBinding
    && decisionBinding.providerId === 'veyra-r504-offline-selfplay-native-inventory-provider-v1'
    && callbackBinding.providerId === decisionBinding.providerId
    && callbackBinding.providerConfigSha256 === decisionBinding.providerConfigSha256
    && callbackBinding.decisionKey === decisionBinding.decisionKey
    && callbackBinding.decisionStateSha256 === decisionBinding.decisionStateSha256
    && callbackBinding.invocation === decisionBinding.invocation
    && callbackBinding.callbackKind === 'actionEnvelopeProvider'
    && Number.isSafeInteger(callbackBinding.callbackInvocation)
    && typeof callbackBinding.requestSha256 === 'string'
    && /^[a-f0-9]{64}$/i.test(callbackBinding.requestSha256);
  if (boundOfflineSelfPlay) return [];

  const sourceFieldStates = Object.prototype.hasOwnProperty.call(actor, 'sourceFieldStates')
    && actor.sourceFieldStates && typeof actor.sourceFieldStates === 'object'
    && !Array.isArray(actor.sourceFieldStates)
    ? actor.sourceFieldStates : null;
  const tokensState = sourceFieldStates
    && Object.prototype.hasOwnProperty.call(sourceFieldStates, 'tokens')
    ? sourceFieldStates.tokens : null;
  const tokensMaxState = sourceFieldStates
    && Object.prototype.hasOwnProperty.call(sourceFieldStates, 'tokens_max')
    ? sourceFieldStates.tokens_max : null;
  const issues = [];
  if (!['number_zero', 'number_positive'].includes(tokensState)) {
    issues.push('actor.tokensSourceType');
  }
  if (tokensMaxState !== 'number_positive') {
    issues.push('actor.tokensMaxSourceType');
  }
  return issues;
}

function isExactFiveVFive(roster) {
  if (!Array.isArray(roster) || roster.length !== 10) return false;
  const ally = roster.filter(unit => String(unit.side) === 'ally');
  const enemy = roster.filter(unit => String(unit.side) === 'enemy');
  return ally.length === 5 && enemy.length === 5;
}

function isExactSolo(roster) {
  if (!Array.isArray(roster) || roster.length !== 2) return false;
  const ally = roster.filter(unit => String(unit.side) === 'ally');
  const enemy = roster.filter(unit => String(unit.side) === 'enemy');
  return ally.length === 1 && enemy.length === 1;
}

module.exports = Object.freeze({ unresolved, hasTokenGainRule, exactNumericTokenLedgerSourceIssues, isExactFiveVFive, isExactSolo });

