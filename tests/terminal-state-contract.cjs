'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const { evaluateTerminalState } = require('../src/core/terminal_state.js');
const Counterfactual = require('../src/strategy/strategic_counterfactual_runner.js');

function knownOutcome(terminal) {
  return Counterfactual.resolveKnownTerminalOutcome(terminal, {
    branchId: 'terminal-state-contract-fixture',
    actionCount: 2
  });
}
function assertUnknownOutcome(terminal) {
  assert.throws(
    () => knownOutcome(terminal),
    error => error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN'
  );
}

const activeRoster = [
  { id: 'a1', side: 'ally', alive: true, hp: 75 },
  { id: 'a2', side: 'ally', alive: false, hp: 0 },
  { id: 'e1', side: 'enemy', alive: true, hp: 1 }
];
const active = evaluateTerminalState({ combatants: activeRoster });
assert.deepEqual(active, {
  terminal: false,
  reason: null,
  winnerSide: null,
  draw: false,
  aliveBySide: { ally: 1, enemy: 1 }
});

const enemyElimination = evaluateTerminalState({
  combatants: [
    { side: 'ally', alive: true, hp: 10 },
    { side: 'enemy', alive: false, hp: 0 }
  ]
});
assert.deepEqual(enemyElimination, {
  terminal: true,
  reason: 'elimination',
  winnerSide: 'ally',
  draw: false,
  outcomeKnown: true,
  aliveBySide: { ally: 1, enemy: 0 }
});
assert.deepEqual(knownOutcome(enemyElimination), {
  winnerSide: 'ally',
  draw: false,
  outcomeKnown: true,
  reason: 'elimination'
});

const allyElimination = evaluateTerminalState({
  combatants: [
    { side: 'ally', alive: false, hp: 0 },
    { side: 'enemy', alive: true, hp: 2 }
  ]
});
assert.equal(allyElimination.winnerSide, 'enemy');
assert.equal(knownOutcome(allyElimination).winnerSide, 'enemy');

const simultaneousElimination = evaluateTerminalState({
  combatants: [
    { side: 'ally', alive: false, hp: 0 },
    { side: 'enemy', alive: false, hp: 0 }
  ]
});
assert.equal(simultaneousElimination.terminal, true);
assert.equal(simultaneousElimination.winnerSide, null);
assert.equal(simultaneousElimination.draw, null);
assert.equal(simultaneousElimination.outcomeKnown, false);
assertUnknownOutcome(simultaneousElimination);

const capturedWinner = evaluateTerminalState({
  matchEnded: true,
  winnerSide: 'enemy'
});
assert.deepEqual(capturedWinner, {
  terminal: true,
  reason: 'captured_match_terminal',
  winnerSide: 'enemy',
  draw: false,
  outcomeKnown: true
});
assert.deepEqual(knownOutcome(capturedWinner), {
  winnerSide: 'enemy',
  draw: false,
  outcomeKnown: true,
  reason: 'captured_match_terminal'
});

const capturedDraw = evaluateTerminalState({
  matchEnded: true,
  winnerSide: null,
  explicitDraw: true
});
assert.deepEqual(capturedDraw, {
  terminal: true,
  reason: 'captured_match_draw',
  winnerSide: null,
  draw: true,
  outcomeKnown: true
});
assert.deepEqual(knownOutcome(capturedDraw), {
  winnerSide: 'draw',
  draw: true,
  outcomeKnown: true,
  reason: 'captured_match_draw'
});

// A terminal flag without a canonical winner or an explicit draw is not a
// loss, win or draw. In particular, null/empty historical winner values are
// not promoted to a draw.
for (const winnerSide of [null, '']) {
  const unknownCapture = evaluateTerminalState({ matchEnded: true, winnerSide });
  assert.equal(unknownCapture.outcomeKnown, false);
  assertUnknownOutcome(unknownCapture);
}
const nonBooleanDraw = { ...capturedDraw, draw: null };
assertUnknownOutcome(nonBooleanDraw);
assertUnknownOutcome({ ...capturedDraw, reason: 'captured_match_terminal' });
assertUnknownOutcome({ ...capturedWinner, winnerSide: 'draw' });
assertUnknownOutcome({ ...capturedWinner, draw: null });
assertUnknownOutcome({ ...capturedWinner, outcomeKnown: false });

// The explicit captured-end flag is an exact boolean, not truthiness. When it
// is not literal true, validated combatant elimination remains authoritative.
const truthyFlagOnly = evaluateTerminalState({
  combatants: [
    { side: 'ally', alive: false, hp: 0 },
    { side: 'enemy', alive: true, hp: 1 }
  ],
  matchEnded: 1,
  winnerSide: 'ally'
});
assert.equal(truthyFlagOnly.winnerSide, 'enemy');

// A side absent from the roster is missing input, not an eliminated side.
// Preserve a terminal winner only when both side partitions are represented,
// including defeated rows for a side that has been eliminated.
for (const incompleteRoster of [
  [{ side: 'ally', alive: true, hp: 10 }],
  [{ side: 'enemy', alive: true, hp: 10 }],
  [
    { side: 'ally', alive: true, hp: 10 },
    { side: 'ally', alive: false, hp: 0 }
  ]
]) {
  assert.throws(
    () => evaluateTerminalState({ combatants: incompleteRoster }),
    error => error.code === 'ENGINE_TERMINAL_ROSTER_SIDE_MISSING'
  );
}

// Captured terminal outcomes remain independently authoritative.
assert.equal(knownOutcome(capturedWinner).winnerSide, 'enemy');

assert.throws(() => evaluateTerminalState({ combatants: [] }), /nonempty array/);
assert.throws(() => evaluateTerminalState({ combatants: null }), /nonempty array/);
assert.throws(() => evaluateTerminalState({ combatants: [{ side: 'spectator', alive: true, hp: 1 }] }), /side ally\|enemy/);
assert.throws(() => evaluateTerminalState({ combatants: [null] }), /side ally\|enemy/);
assert.throws(() => evaluateTerminalState({ combatants: [{ side: 'ally', alive: 1, hp: 1 }] }), /boolean alive and finite nonnegative hp/);
assert.throws(() => evaluateTerminalState({ combatants: [{ side: 'ally', alive: true, hp: Number.NaN }] }), /boolean alive and finite nonnegative hp/);
assert.throws(() => evaluateTerminalState({ combatants: [{ side: 'ally', alive: false, hp: -1 }] }), /boolean alive and finite nonnegative hp/);
assert.throws(() => evaluateTerminalState({ combatants: [{ side: 'ally', alive: true, hp: 0 }] }), /alive flag conflicts with HP/);
assert.throws(() => evaluateTerminalState({ combatants: [{ side: 'ally', alive: false, hp: 1 }] }), /alive flag conflicts with HP/);

assert.throws(() => evaluateTerminalState({
  matchEnded: true,
  winnerSide: 'draw'
}), /winnerSide must be ally, enemy, null, or empty/);
assert.throws(() => evaluateTerminalState({
  matchEnded: true,
  winnerSide: 'ally',
  explicitDraw: true
}), /cannot also have a winning side/);

process.stdout.write('Plan 07 terminal predicate and terminal outcome resolver contract passed\\n');
