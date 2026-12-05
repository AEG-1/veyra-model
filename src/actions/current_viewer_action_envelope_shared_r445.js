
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
    'tokenGain', 'token_gain', 'freeTokenChance', 'free_token_chance',
    'tokenRefund', 'token_refund', 'tokenReward', 'token_reward'
  ];
  return keys.some(key => Object.prototype.hasOwnProperty.call(skillRow || {}, key)
    || Object.prototype.hasOwnProperty.call(riderRow || {}, key));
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

module.exports = Object.freeze({ unresolved, hasTokenGainRule, isExactFiveVFive, isExactSolo });

