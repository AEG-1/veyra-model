
'use strict';

const { validateAegisProtectionState } = __require('src/core/effects.js');

function aegisRecipientSetKey(ids) {
  return (ids || []).map(String).sort().join('|');
}

function requireExplicitAegisProtectionLedger(unit) {
  const descriptor = Object.getOwnPropertyDescriptor(unit, 'aegisProtections');
  if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
      || !Array.isArray(descriptor.value)) {
    const error = new TypeError(
      `${unit.id == null ? 'recipient' : unit.id}.aegisProtections must be an own array`
    );
    error.code = 'STRATEGY_AEGIS_STATE_INVALID';
    error.recipientId = unit.id == null ? null : String(unit.id);
    throw error;
  }
  return validateAegisProtectionState(unit);
}

function listAegisRecipientSets(roster, actor) {
  if (!Array.isArray(roster)) throw new TypeError('Aegis recipient enumeration requires a roster array');
  if (!actor || typeof actor !== 'object' || Array.isArray(actor) || actor.id == null || actor.side == null) {
    throw new TypeError('Aegis recipient enumeration requires an explicit actor record');
  }

  // An empty Aegis ledger is meaningful only when the roster source actually
  // supplied it. Effects.makeCombatant() supplies an own [] for trusted
  // simulator-created units; other callers must also supply an own data-array.
  // Do not let a missing, inherited, accessor-backed or null ledger masquerade
  // as "no active protection" during candidate enumeration.
  for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
    const unit = roster[rosterIndex];
    if (!unit || typeof unit !== 'object' || Array.isArray(unit)) {
      const error = new TypeError('Aegis roster entries must be combatant records');
      error.code = 'STRATEGY_AEGIS_STATE_INVALID';
      throw error;
    }
    if (unit.slotVacant === true) continue;
    requireExplicitAegisProtectionLedger(unit);
  }

  const candidates = roster.filter(unit => unit && unit.slotVacant !== true
    && String(unit.side) === String(actor.side)
    && String(unit.id) !== String(actor.id)
    && unit.alive === true && Number(unit.hp) > 0
    && validateAegisProtectionState(unit).every(link => Number(link.actionsRemaining) <= 0
      || String(link.protectorId) === String(actor.id)))
    .map(unit => String(unit.id)).sort();
  const sets = candidates.map(id => [id]);
  for (let i = 0; i < candidates.length; i += 1) {
    for (let j = i + 1; j < candidates.length; j += 1) sets.push([candidates[i], candidates[j]]);
  }
  return sets.sort((a, b) => a.length - b.length || a.join('|').localeCompare(b.join('|')));
}

module.exports = Object.freeze({ aegisRecipientSetKey, listAegisRecipientSets });

