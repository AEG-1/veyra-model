
'use strict';

/**
 * Evaluate explicit match termination and elimination without imposing a turn cap.
 * This is a terminal predicate, not a turn scheduler or a full-match runner.
 */
function evaluateTerminalState({ combatants, matchEnded = false, winnerSide = null, explicitDraw = false } = {}) {
  if (matchEnded === true) {
    const knownWinner = winnerSide === 'ally' || winnerSide === 'enemy';
    if (winnerSide != null && winnerSide !== '' && !knownWinner) throw new TypeError('winnerSide must be ally, enemy, null, or empty');
    if (explicitDraw === true && knownWinner) throw new TypeError('A confirmed draw cannot also have a winning side');
    return {
      terminal: true,
      reason: explicitDraw ? 'captured_match_draw' : 'captured_match_terminal',
      winnerSide: knownWinner ? winnerSide : null,
      draw: explicitDraw === true,
      outcomeKnown: knownWinner || explicitDraw === true
    };
  }
  if (!Array.isArray(combatants) || combatants.length === 0) {
    throw new TypeError('combatants must be a nonempty array when matchEnded is false');
  }

  const aliveBySide = { ally: 0, enemy: 0 };
  const representedSides = new Set();
  for (let index = 0; index < combatants.length; index += 1) {
    const unit = combatants[index];
    if (!unit || typeof unit !== 'object' || !['ally', 'enemy'].includes(unit.side)) {
      throw new TypeError(`combatants[${index}] requires side ally|enemy`);
    }
    if (typeof unit.alive !== 'boolean' || typeof unit.hp !== 'number' || !Number.isFinite(unit.hp) || unit.hp < 0) {
      throw new TypeError(`combatants[${index}] requires boolean alive and finite nonnegative hp`);
    }
    if (unit.alive !== (unit.hp > 0)) throw new RangeError(`combatants[${index}] alive flag conflicts with HP`);
    if (Object.prototype.hasOwnProperty.call(unit, 'slotVacant')
        && typeof unit.slotVacant !== 'boolean') {
      const error = new TypeError(`combatants[${index}].slotVacant must be boolean when supplied`);
      error.code = 'ENGINE_TERMINAL_VACANCY_STATE_INVALID';
      throw error;
    }
    if (unit.slotVacant === true) {
      if (unit.alive !== false || unit.hp !== 0) {
        const error = new TypeError('vacant initiative slots must remain inert with alive=false and hp=0');
        error.code = 'ENGINE_TERMINAL_VACANCY_STATE_INVALID';
        throw error;
      }
      continue;
    }
    representedSides.add(unit.side);
    if (unit.alive) aliveBySide[unit.side] += 1;
  }

  if (!representedSides.has('ally') || !representedSides.has('enemy')) {
    const error = new TypeError('combatants must include at least one ally and one enemy roster row');
    error.code = 'ENGINE_TERMINAL_ROSTER_SIDE_MISSING';
    throw error;
  }

  if (aliveBySide.ally > 0 && aliveBySide.enemy > 0) {
    return { terminal: false, reason: null, winnerSide: null, draw: false, aliveBySide };
  }
  if (aliveBySide.ally === 0 && aliveBySide.enemy === 0) {
    return { terminal: true, reason: 'simultaneous_elimination', winnerSide: null, draw: null, outcomeKnown: false, aliveBySide };
  }
  return {
    terminal: true,
    reason: 'elimination',
    winnerSide: aliveBySide.ally > 0 ? 'ally' : 'enemy',
    draw: false,
    outcomeKnown: true,
    aliveBySide
  };
}

module.exports = { evaluateTerminalState };

