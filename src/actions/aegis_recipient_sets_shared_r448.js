
'use strict';

const { validateAegisProtectionState } = __require('src/core/effects.js');

function aegisRecipientSetKey(ids) {
  return (ids || []).map(String).sort().join('|');
}

function listAegisRecipientSets(roster, actor) {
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

