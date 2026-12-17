
'use strict';

/**
 * Evaluate explicit match termination and elimination without imposing a turn cap.
 * This is a terminal predicate, not a turn scheduler or a full-match runner.
 */
const TERMINAL_INPUT_ERRORS = new WeakSet();

function terminalInputError(message, code, field) {
  const error = new TypeError(message);
  error.code = code;
  if (field) error.field = field;
  TERMINAL_INPUT_ERRORS.add(error);
  return error;
}

function readTerminalOwnData(record, fields, { code, context, optional = [] } = {}) {
  if (!record || typeof record !== 'object') {
    throw terminalInputError(`${context} must be a plain own-data record`, code);
  }

  try {
    if (Array.isArray(record)) {
      throw terminalInputError(`${context} must be a plain own-data record`, code);
    }
    const prototype = Object.getPrototypeOf(record);
    if (prototype !== Object.prototype && prototype !== null) {
      throw terminalInputError(`${context} must not inherit terminal fields`, code);
    }
    const values = Object.create(null);
    let tracksIdentity = false;
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      if (fields[fieldIndex] === 'id') tracksIdentity = true;
    }
    let identityPresent = false;
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      const descriptor = Object.getOwnPropertyDescriptor(record, field);
      if (!descriptor) {
        let isOptional = false;
        for (let optionalIndex = 0; optionalIndex < optional.length; optionalIndex += 1) {
          if (optional[optionalIndex] === field) {
            isOptional = true;
            break;
          }
        }
        if (field === 'id') identityPresent = false;
        if (isOptional) continue;
        values[field] = undefined;
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value') || descriptor.enumerable !== true) {
        throw terminalInputError(`${context}.${field} must be an enumerable own data property`, code, field);
      }
      if (field === 'id') identityPresent = true;
      values[field] = descriptor.value;
    }
    if (tracksIdentity) values._terminalHasId = identityPresent;
    return values;
  } catch (error) {
    if (TERMINAL_INPUT_ERRORS.has(error)) throw error;
    throw terminalInputError(`${context} own-data inspection failed`, code);
  }
}
function snapshotTerminalCombatants(combatants) {
  let isArray;
  try {
    isArray = Array.isArray(combatants);
  } catch (_error) {
    throw terminalInputError(
      'combatants array own-data inspection failed',
      'ENGINE_TERMINAL_ROSTER_INPUT_INVALID'
    );
  }
  if (!isArray) {
    throw terminalInputError(
      'combatants must be a nonempty array when matchEnded is false',
      'ENGINE_TERMINAL_ROSTER_INPUT_INVALID'
    );
  }

  let length;
  try {
    const prototype = Object.getPrototypeOf(combatants);
    const lengthDescriptor = Object.getOwnPropertyDescriptor(combatants, 'length');
    length = lengthDescriptor && Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
      ? lengthDescriptor.value : null;
    if (prototype !== Array.prototype || !Number.isSafeInteger(length) || length > 100) {
      throw terminalInputError(
        'combatants must be a dense ordinary array of at most 100 rows',
        'ENGINE_TERMINAL_ROSTER_INPUT_INVALID'
      );
    }
    if (length < 1) {
      throw terminalInputError(
        'combatants must be a nonempty array when matchEnded is false',
        'ENGINE_TERMINAL_ROSTER_INPUT_INVALID'
      );
    }
  } catch (error) {
    if (TERMINAL_INPUT_ERRORS.has(error)) throw error;
    throw terminalInputError(
      'combatants array own-data inspection failed',
      'ENGINE_TERMINAL_ROSTER_INPUT_INVALID'
    );
  }

  // Allocate all internal collections before inspecting caller-owned rows.
  // Proxy descriptor traps may poison mutable Array/Set prototype methods.
  const snapshots = new Array(length);
  const identitySources = new Array(length);
  for (let index = 0; index < length; index += 1) {
    let slot;
    try {
      slot = Object.getOwnPropertyDescriptor(combatants, String(index));
    } catch (_error) {
      throw terminalInputError(
        `combatants[${index}] own-data inspection failed`,
        'ENGINE_TERMINAL_ROSTER_INPUT_INVALID',
        String(index)
      );
    }
    if (!slot || !Object.prototype.hasOwnProperty.call(slot, 'value') || slot.enumerable !== true) {
      throw terminalInputError(
        `combatants[${index}] must be a dense own-data slot`,
        'ENGINE_TERMINAL_ROSTER_INPUT_INVALID',
        String(index)
      );
    }
    const unit = slot.value;
    identitySources[index] = unit;
    snapshots[index] = readTerminalOwnData(unit,
      ['id', 'side', 'alive', 'hp', 'slotVacant'], {
        code: 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
        context: `combatants[${index}]`,
        optional: ['id', 'slotVacant']
      });
  }

  // Preserve legacy minimal fixtures when every row is anonymous. Once any
  // actor ID is supplied, however, the entire roster must be identified with
  // valid, unique IDs under Engine's String-normalized identity convention.
  // Use bounded numeric scans, not mutable Array/Set methods after Proxy traps.
  let identityMode = null;
  const normalizedIds = new Array(length);
  let identityCount = 0;
  for (let index = 0; index < length; index += 1) {
    const row = snapshots[index];
    const hasId = row._terminalHasId === true;
    if (identityMode === null) identityMode = hasId;
    else if (identityMode !== hasId) {
      throw terminalInputError(
        'combatants must either all carry actor IDs or all omit actor IDs',
        'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
        'id'
      );
    }
    if (!hasId) continue;

    const id = row.id;
    if (!((typeof id === 'string' && id.trim().length > 0)
        || (typeof id === 'number' && Number.isFinite(id)))) {
      throw terminalInputError(
        `combatants[${index}].id must be a nonempty string or finite number`,
        'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
        'id'
      );
    }
    const identity = String(id);
    for (let priorIndex = 0; priorIndex < identityCount; priorIndex += 1) {
      if (normalizedIds[priorIndex] === identity) {
        throw terminalInputError(
          `combatants contains duplicate actor ID ${identity}`,
          'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
          'id'
        );
      }
    }
    normalizedIds[identityCount] = identity;
    identityCount += 1;
  }

  // Revalidate both identity presence and its value after the complete roster
  // has been inspected. Two sweeps catch cross-row Proxy re-entrancy.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < identitySources.length; index += 1) {
      const current = readTerminalOwnData(identitySources[index], ['id'], {
        code: 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
        context: `combatants[${index}]`,
        optional: ['id']
      });
      if (snapshots[index]._terminalHasId !== current._terminalHasId
          || !Object.is(snapshots[index].id, current.id)) {
        throw terminalInputError(
          `combatants[${index}].id changed during terminal roster inspection`,
          'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
          'id'
        );
      }
    }
  }
  return snapshots;
}

/**
 * Evaluate explicit match termination and elimination without imposing a turn cap.
 * This is a terminal predicate, not a turn scheduler or a full-match runner.
 *
 * The evaluator consumes only enumerable own-data fields. Terminal attribution
 * must not execute accessors or inherit side/HP/terminal flags from caller objects.
 */
function evaluateTerminalState(input = {}) {
  const captured = readTerminalOwnData(input,
    ['combatants', 'matchEnded', 'winnerSide', 'explicitDraw'], {
      code: 'ENGINE_TERMINAL_INPUT_INVALID',
      context: 'terminal input',
      optional: ['combatants', 'matchEnded', 'winnerSide', 'explicitDraw']
    });
  // Distinguish an omitted optional flag from an explicitly supplied
  // undefined value. Only omission receives the documented default.
  const hasMatchEnded = Object.prototype.hasOwnProperty.call(captured, 'matchEnded');
  const hasWinnerSide = Object.prototype.hasOwnProperty.call(captured, 'winnerSide');
  const hasExplicitDraw = Object.prototype.hasOwnProperty.call(captured, 'explicitDraw');
  const matchEnded = hasMatchEnded ? captured.matchEnded : false;
  const winnerSide = hasWinnerSide ? captured.winnerSide : null;
  const explicitDraw = hasExplicitDraw ? captured.explicitDraw : false;

  if (hasMatchEnded && typeof matchEnded !== 'boolean') {
    throw terminalInputError(
      'matchEnded must be boolean when supplied',
      'ENGINE_TERMINAL_INPUT_INVALID',
      'matchEnded'
    );
  }
  if (hasExplicitDraw && typeof explicitDraw !== 'boolean') {
    throw terminalInputError(
      'explicitDraw must be boolean when supplied',
      'ENGINE_TERMINAL_INPUT_INVALID',
      'explicitDraw'
    );
  }
  if (hasWinnerSide && winnerSide !== null && winnerSide !== ''
      && winnerSide !== 'ally' && winnerSide !== 'enemy') {
    throw terminalInputError(
      'winnerSide must be ally, enemy, null, or empty',
      'ENGINE_TERMINAL_INPUT_INVALID',
      'winnerSide'
    );
  }
  if (explicitDraw === true && matchEnded !== true) {
    throw terminalInputError(
      'explicitDraw true requires matchEnded true',
      'ENGINE_TERMINAL_INPUT_INVALID',
      'explicitDraw'
    );
  }

  if (matchEnded === true) {
    const knownWinner = winnerSide === 'ally' || winnerSide === 'enemy';
    if (explicitDraw === true && knownWinner) {
      throw terminalInputError(
        'A confirmed draw cannot also have a winning side',
        'ENGINE_TERMINAL_INPUT_INVALID',
        'winnerSide'
      );
    }
    return {
      terminal: true,
      reason: explicitDraw ? 'captured_match_draw' : 'captured_match_terminal',
      winnerSide: knownWinner ? winnerSide : null,
      draw: explicitDraw === true,
      outcomeKnown: knownWinner || explicitDraw === true
    };
  }

  const combatants = snapshotTerminalCombatants(captured.combatants);

  const aliveBySide = { ally: 0, enemy: 0 };
  let representedAlly = false;
  let representedEnemy = false;
  for (let index = 0; index < combatants.length; index += 1) {
    const unit = combatants[index];
    if (unit.side !== 'ally' && unit.side !== 'enemy') {
      throw terminalInputError(
        `combatants[${index}] requires side ally|enemy`,
        'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
        'side'
      );
    }
    if (typeof unit.alive !== 'boolean') {
      throw terminalInputError(
        `combatants[${index}].alive must be boolean`,
        'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
        'alive'
      );
    }
    if (typeof unit.hp !== 'number' || !Number.isFinite(unit.hp) || unit.hp < 0) {
      throw terminalInputError(
        `combatants[${index}].hp must be finite and nonnegative`,
        'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
        'hp'
      );
    }
    if (unit.alive !== (unit.hp > 0)) {
      throw terminalInputError(
        `combatants[${index}] alive flag conflicts with HP`,
        'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID'
      );
    }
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
    if (unit.side === 'ally') representedAlly = true;
    else representedEnemy = true;
    if (unit.alive) aliveBySide[unit.side] += 1;
  }

  if (!representedAlly || !representedEnemy) {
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
const TERMINAL_STATE_EVALUATOR_SOURCE = Object.freeze({
  schema: 'veyra.core.terminal_state_evaluator_source.v1',
  terminalInputErrorRegistry: TERMINAL_INPUT_ERRORS.constructor.name,
  terminalInputError: terminalInputError.toString(),
  readTerminalOwnData: readTerminalOwnData.toString(),
  snapshotTerminalCombatants: snapshotTerminalCombatants.toString(),
  evaluateTerminalState: evaluateTerminalState.toString()
});

module.exports = { evaluateTerminalState, TERMINAL_STATE_EVALUATOR_SOURCE };

