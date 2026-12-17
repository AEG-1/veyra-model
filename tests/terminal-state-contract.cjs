'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const TerminalState = require('../src/core/terminal_state.js');
const { evaluateTerminalState } = TerminalState;
const terminalEvaluatorSource = TerminalState.TERMINAL_STATE_EVALUATOR_SOURCE;
assert.ok(terminalEvaluatorSource && Object.isFrozen(terminalEvaluatorSource),
  'the maintained terminal evaluator exports an immutable implementation-source descriptor');
assert.deepEqual(Object.keys(terminalEvaluatorSource).sort(), [
  'capturedIntrinsics', 'evaluateTerminalState', 'readTerminalOwnData', 'schema',
  'snapshotTerminalCombatants', 'terminalHasOwn', 'terminalInputError',
  'terminalInputErrorRegistry', 'terminalInputRegistryAdd', 'terminalInputRegistryHas'
].sort(), 'the descriptor includes the complete terminal predicate helper boundary');
assert.equal(terminalEvaluatorSource.schema, 'veyra.core.terminal_state_evaluator_source.v1');
assert.equal(terminalEvaluatorSource.terminalInputErrorRegistry, 'WeakSet',
  'the descriptor binds the private branded-error registry semantics');
for (const field of ['terminalHasOwn', 'terminalInputRegistryHas',
  'terminalInputRegistryAdd', 'terminalInputError', 'readTerminalOwnData',
  'snapshotTerminalCombatants', 'evaluateTerminalState']) {
  assert.equal(typeof terminalEvaluatorSource[field], 'string');
  assert.ok(terminalEvaluatorSource[field].length > 0);
}
assert.ok(terminalEvaluatorSource.terminalHasOwn.includes('TERMINAL_INTRINSICS.ReflectApply'));
assert.ok(terminalEvaluatorSource.terminalInputRegistryHas.includes('TERMINAL_INTRINSICS.WeakSetHas'));
assert.ok(terminalEvaluatorSource.terminalInputRegistryAdd.includes('TERMINAL_INTRINSICS.WeakSetAdd'));
assert.ok(terminalEvaluatorSource.terminalInputError.includes('terminalInputRegistryAdd(error)'));
assert.ok(Object.isFrozen(terminalEvaluatorSource.capturedIntrinsics));
assert.deepEqual(terminalEvaluatorSource.capturedIntrinsics, [
  'Array', 'ArrayIsArray', 'ArrayPrototype', 'NumberIsFinite', 'NumberIsSafeInteger',
  'ObjectCreate', 'ObjectDefineProperty', 'ObjectGetOwnPropertyDescriptor',
  'ObjectGetPrototypeOf', 'ObjectIs', 'ObjectPrototype', 'ObjectPrototypeHasOwnProperty',
  'ReflectApply', 'String', 'StringTrim', 'TypeError', 'WeakSet', 'WeakSetAdd', 'WeakSetHas'
].sort());
assert.ok(terminalEvaluatorSource.readTerminalOwnData.includes('TERMINAL_INTRINSICS.ObjectGetOwnPropertyDescriptor'));
assert.ok(terminalEvaluatorSource.snapshotTerminalCombatants.includes('TERMINAL_INTRINSICS.StringTrim'));
assert.ok(terminalEvaluatorSource.snapshotTerminalCombatants.includes('readTerminalOwnData'));
assert.ok(terminalEvaluatorSource.evaluateTerminalState.includes('snapshotTerminalCombatants'),
  'changes in own-data helpers must be represented in the source identity');
const { createVacantSlot } = require('../src/core/roster_slots.js');
const Counterfactual = require('../src/strategy/strategic_counterfactual_runner.js');

assert.equal(Counterfactual.SIMULATION_VERSION, 'r421_rampage_howl_captured_modifier_variants_v1',
  'the action-comparison receipt extension does not change the pinned simulator mechanics version');
assert.equal(Counterfactual.ACTION_COMPARISON_TERMINAL_RECEIPT_VERSION, 'r273_action_terminal_receipt_v2',
  'the new unresolved-terminal representation has its own configuration identity');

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

// Every terminal roster is identity-complete. Distinct actor identities are
// required so one actor cannot be counted on both sides or inflate a survivor count.
const identifiedActiveRoster = [
  { id: 'ally-unique', side: 'ally', alive: true, hp: 75 },
  { id: 'enemy-unique', side: 'enemy', alive: true, hp: 1 }
];
assert.deepEqual(evaluateTerminalState({ combatants: identifiedActiveRoster }), active,
  'a fully identified roster preserves the ordinary terminal result');
for (const duplicateRoster of [
  [
    { id: 'shared-actor', side: 'ally', alive: true, hp: 75 },
    { id: 'shared-actor', side: 'enemy', alive: false, hp: 0 }
  ],
  [
    { id: 7, side: 'ally', alive: true, hp: 75 },
    { id: '7', side: 'enemy', alive: false, hp: 0 }
  ]
]) {
  assert.throws(() => evaluateTerminalState({ combatants: duplicateRoster }),
    error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID'
      && error.field === 'id',
    'duplicate actor identity must fail before terminal attribution');
}
assert.throws(() => evaluateTerminalState({ combatants: [
  { id: 'identified-actor', side: 'ally', alive: true, hp: 75 },
  { side: 'enemy', alive: true, hp: 1 }
] }), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID'
  && error.field === 'id',
'partially identified rosters must not mix source-bound and anonymous actor identities');
assert.throws(() => evaluateTerminalState({ combatants: [
  { id: ' ', side: 'ally', alive: true, hp: 75 },
  { id: 'enemy-unique', side: 'enemy', alive: true, hp: 1 }
] }), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID'
  && error.field === 'id',
'blank actor IDs must fail before terminal attribution');
{
  let identityGetterReads = 0;
  const accessorIdentity = { id: 'fixture-ally', side: 'ally', alive: true, hp: 75 };
  Object.defineProperty(accessorIdentity, 'id', {
    enumerable: true,
    get() {
      identityGetterReads += 1;
      return 'forged-actor';
    }
  });
  assert.throws(() => evaluateTerminalState({ combatants: [
    accessorIdentity,
    { id: 'enemy-unique', side: 'enemy', alive: true, hp: 1 }
  ] }), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID'
    && error.field === 'id',
  'terminal actor identity must be read only from an own data descriptor');
  assert.equal(identityGetterReads, 0,
    'terminal identity validation must never execute a caller-owned ID getter');
}

// A later row's descriptor trap can re-enter after an earlier row's first
// identity verification and mutate that earlier actor ID. The second complete
// sweep must catch the stale uniqueness snapshot before terminal attribution.
{
  const first = { id: 'ally-unique', side: 'ally', alive: true, hp: 75 };
  const secondTarget = { id: 'enemy-unique', side: 'enemy', alive: false, hp: 0 };
  let identitySweepStarted = false;
  let mutationApplied = false;
  const second = new Proxy(secondTarget, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'side') identitySweepStarted = true;
      if (field === 'id' && identitySweepStarted && !mutationApplied) {
        mutationApplied = true;
        const descriptor = Object.getOwnPropertyDescriptor(first, 'id');
        Object.defineProperty(first, 'id', { ...descriptor, value: 'enemy-unique' });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  assert.throws(() => evaluateTerminalState({ combatants: [first, second] }),
    error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID'
      && error.field === 'id',
    'a cross-row identity mutation after an earlier identity read must fail closed');
  assert.equal(mutationApplied, true,
    'the regression must exercise the later-row descriptor trap');
}

// Preserve the existing minimal predicate contract: when every row is
// anonymous, terminal inference remains available without fabricated IDs.
{
  const anonymousElimination = evaluateTerminalState({ combatants: [
    { side: 'ally', alive: true, hp: 75 },
    { side: 'enemy', alive: false, hp: 0 }
  ] });
  assert.equal(anonymousElimination.terminal, true);
  assert.equal(anonymousElimination.winnerSide, 'ally');
  assert.equal(anonymousElimination.aliveBySide.ally, 1);
  assert.equal(anonymousElimination.aliveBySide.enemy, 0);
}

// Caller-owned descriptor traps may poison mutable collection methods in the
// same realm. Identity capture and duplicate rejection must remain reliable.
{
  const originalPush = Array.prototype.push;
  const originalFilter = Array.prototype.filter;
  const originalIncludes = Array.prototype.includes;
  const originalSetHas = Set.prototype.has;
  const originalSetAdd = Set.prototype.add;
  let poisonApplied = false;
  const laterTarget = { id: 'shared-actor', side: 'enemy', alive: false, hp: 0 };
  const later = new Proxy(laterTarget, {
    getOwnPropertyDescriptor(target, field) {
      if (!poisonApplied && field === 'id') {
        poisonApplied = true;
        Array.prototype.push = function () { return this.length; };
        Array.prototype.filter = function () { return []; };
        Array.prototype.includes = function () { return false; };
        Set.prototype.has = function () { return false; };
        Set.prototype.add = function () { return this; };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  let failure = null;
  try {
    evaluateTerminalState({ combatants: [
      { id: 'shared-actor', side: 'ally', alive: true, hp: 75 },
      later
    ] });
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype.push = originalPush;
    Array.prototype.filter = originalFilter;
    Array.prototype.includes = originalIncludes;
    Set.prototype.has = originalSetHas;
    Set.prototype.add = originalSetAdd;
  }
  assert.equal(poisonApplied, true,
    'the later actor must poison shared intrinsics during own-data capture');
  assert.equal(failure && failure.code, 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
    'duplicate IDs must still fail closed while Array and Set methods are poisoned');
  assert.equal(failure && failure.field, 'id');
}

// A same-realm descriptor trap can replace global constructors and the
// WeakSet/Reflect/Object methods used by error normalization. The terminal
// boundary must still return its branded native input error.
{
  const NativeTypeError = globalThis.TypeError;
  const NativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const NativeDefineProperty = Object.defineProperty;
  const NativeGetPrototypeOf = Object.getPrototypeOf;
  const NativeHasOwnProperty = Object.prototype.hasOwnProperty;
  const NativeWeakSetHas = WeakSet.prototype.has;
  const NativeWeakSetAdd = WeakSet.prototype.add;
  const NativeReflectApply = Reflect.apply;
  let poisonCalls = 0;
  let trapReached = false;
  const poison = function terminalPagePoison() {
    poisonCalls += 1;
    throw new NativeTypeError('a poisoned terminal intrinsic was called');
  };
  const input = new Proxy({
    combatants: activeRoster,
    matchEnded: false
  }, {
    getPrototypeOf(target) {
      globalThis.TypeError = poison;
      Object.getOwnPropertyDescriptor = poison;
      Object.defineProperty = poison;
      Object.getPrototypeOf = poison;
      Object.prototype.hasOwnProperty = poison;
      WeakSet.prototype.has = poison;
      WeakSet.prototype.add = poison;
      Reflect.apply = poison;
      return NativeGetPrototypeOf(target);
    },
    getOwnPropertyDescriptor(target, field) {
      if (field === 'matchEnded') {
        trapReached = true;
        throw new NativeTypeError('descriptor trap rejected matchEnded');
      }
      return NativeGetOwnPropertyDescriptor(target, field);
    }
  });
  let failure = null;
  try {
    evaluateTerminalState(input);
  } catch (error) {
    failure = error;
  } finally {
    globalThis.TypeError = NativeTypeError;
    Object.getOwnPropertyDescriptor = NativeGetOwnPropertyDescriptor;
    Object.defineProperty = NativeDefineProperty;
    Object.getPrototypeOf = NativeGetPrototypeOf;
    Object.prototype.hasOwnProperty = NativeHasOwnProperty;
    WeakSet.prototype.has = NativeWeakSetHas;
    WeakSet.prototype.add = NativeWeakSetAdd;
    Reflect.apply = NativeReflectApply;
  }
  assert.equal(trapReached, true,
    'the Proxy must mutate the realm after terminal reflection starts');
  assert.equal(poisonCalls, 0,
    'error normalization must not dispatch any replaced constructor/registry/reflection intrinsic');
  assert.ok(failure instanceof NativeTypeError,
    'the reported validation failure must retain the module-captured native TypeError');
  assert.equal(failure.code, 'ENGINE_TERMINAL_INPUT_INVALID',
    'descriptor failure must retain the stable terminal input error code');
}


// Caller-owned roster reflection may execute before the ID validity pass.
// Capture String.prototype.trim so a Proxy cannot rewrite the meaning of a
// previously read actor ID before it is checked.
{
  const NativeTrim = String.prototype.trim;
  const NativeError = Error;
  let poisonCalls = 0;
  const poisonTrim = function terminalPoisonTrim() {
    poisonCalls += 1;
    throw new NativeError('poisoned String.prototype.trim was called');
  };
  const makeRow = (id, side) => new Proxy({
    id, side, alive: true, hp: 10
  }, {
    getPrototypeOf(target) {
      String.prototype.trim = poisonTrim;
      return Object.getPrototypeOf(target);
    }
  });
  let outcome = null;
  let failure = null;
  try {
    outcome = evaluateTerminalState({
      combatants: [
        makeRow('fixture-ally', 'ally'),
        makeRow('fixture-enemy', 'enemy')
      ]
    });
  } catch (error) {
    failure = error;
  } finally {
    String.prototype.trim = NativeTrim;
  }
  assert.equal(poisonCalls, 0,
    'terminal ID validation must not dispatch a String.prototype.trim replaced by a source Proxy');
  assert.equal(failure, null,
    'poisoned page trim must not disrupt otherwise valid terminal roster attribution');
  assert.deepEqual(outcome, {
    terminal: false, reason: null, winnerSide: null, draw: false,
    aliveBySide: { ally: 1, enemy: 1 }
  });
}


const enemyElimination = evaluateTerminalState({
  combatants: [
    { id: 'fixture-ally', side: 'ally', alive: true, hp: 10 },
    { id: 'fixture-enemy', side: 'enemy', alive: false, hp: 0 }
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
    { id: 'fixture-ally', side: 'ally', alive: false, hp: 0 },
    { id: 'fixture-enemy', side: 'enemy', alive: true, hp: 2 }
  ]
});
assert.equal(allyElimination.winnerSide, 'enemy');
assert.equal(knownOutcome(allyElimination).winnerSide, 'enemy');

const simultaneousElimination = evaluateTerminalState({
  combatants: [
    { id: 'fixture-ally', side: 'ally', alive: false, hp: 0 },
    { id: 'fixture-enemy', side: 'enemy', alive: false, hp: 0 }
  ]
});
assert.equal(simultaneousElimination.terminal, true);
assert.equal(simultaneousElimination.winnerSide, null);
assert.equal(simultaneousElimination.draw, null);
assert.equal(simultaneousElimination.outcomeKnown, false);
assertUnknownOutcome(simultaneousElimination);
assert.deepEqual(Counterfactual.resolveActionComparisonTerminalOutcome(simultaneousElimination, {
  branchId: 'terminal-state-contract-fixture',
  actionCount: 2
}), {
  winnerSide: null,
  draw: null,
  outcomeKnown: false,
  reason: 'simultaneous_elimination'
}, 'action comparison retains a complete explicit-unknown terminal receipt without inventing utility');
assert.throws(() => Counterfactual.resolveActionComparisonTerminalOutcome({
  ...simultaneousElimination,
  draw: false
}, { branchId: 'malformed-unknown-branch', actionCount: 2 }),
error => error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN',
'unknown winner with a contradictory draw value remains rejected');
assert.throws(() => Counterfactual.resolveActionComparisonTerminalOutcome({
  ...simultaneousElimination,
  winnerSide: 'ally'
}, { branchId: 'malformed-unknown-branch', actionCount: 2 }),
error => error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN',
'unknown outcome cannot carry a fabricated winner');
const candidateRanking = Counterfactual.rankActionComparisonCandidates([
  { actionKey: 'known-win', outcomeKnown: true, winnerSide: 'ally', draw: false, terminalUtility: 1 },
  { actionKey: 'unknown-sibling', outcomeKnown: false, winnerSide: null, draw: null, terminalUtility: null },
  { actionKey: 'known-loss', outcomeKnown: true, winnerSide: 'enemy', draw: false, terminalUtility: 0 }
]);
assert.deepEqual(candidateRanking.rankedActions.map(row => ({
  actionKey: row.actionKey, rank: row.rank, regretFromBest: row.regretFromBest
})), [
  { actionKey: 'known-win', rank: 1, regretFromBest: 0 },
  { actionKey: 'known-loss', rank: 2, regretFromBest: 1 },
  { actionKey: 'unknown-sibling', rank: null, regretFromBest: null }
], 'unknown candidate outcomes are not assigned numeric ranks or regret');
assert.deepEqual(candidateRanking.recommendation, {
  status: 'unresolved_terminal_outcomes',
  actionKeys: [],
  unresolvedActionKeys: ['unknown-sibling']
}, 'one unresolved candidate prevents a global recommendation');
const allUnknownRanking = Counterfactual.rankActionComparisonCandidates([
  { actionKey: 'unknown-b', outcomeKnown: false, winnerSide: null, draw: null, terminalUtility: null },
  { actionKey: 'unknown-a', outcomeKnown: false, winnerSide: null, draw: null, terminalUtility: null }
]);
assert.deepEqual(allUnknownRanking.recommendation, {
  status: 'unresolved_terminal_outcomes',
  actionKeys: [],
  unresolvedActionKeys: ['unknown-a', 'unknown-b']
}, 'an all-unknown candidate set has no recommendation or synthesized utility');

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

// A non-boolean captured-end flag is malformed input, not a false value.
assert.throws(() => evaluateTerminalState({
  combatants: [
    { id: 'fixture-ally', side: 'ally', alive: false, hp: 0 },
    { id: 'fixture-enemy', side: 'enemy', alive: true, hp: 1 }
  ],
  matchEnded: 1,
  winnerSide: 'ally'
}), error => error.code === 'ENGINE_TERMINAL_INPUT_INVALID'
  && error.field === 'matchEnded');

// A side absent from the roster is missing input, not an eliminated side.
// Preserve a terminal winner only when both side partitions are represented,
// including defeated rows for a side that has been eliminated.
for (const incompleteRoster of [
  [{ id: 'fixture-ally', side: 'ally', alive: true, hp: 10 }],
  [{ id: 'fixture-enemy', side: 'enemy', alive: true, hp: 10 }],
  [
    { id: 'fixture-ally-first', side: 'ally', alive: true, hp: 10 },
    { id: 'fixture-ally-second', side: 'ally', alive: false, hp: 0 }
  ]
]) {
  assert.throws(
    () => evaluateTerminalState({ combatants: incompleteRoster }),
    error => error.code === 'ENGINE_TERMINAL_ROSTER_SIDE_MISSING'
  );
}

// Vacant initiative slots are not real participants and cannot stand in
// for an eliminated or missing team. A side must contain at least one real
// combatant before terminal elimination can be inferred.
const vacantSide = side => Array.from({ length: 5 }, (_, index) =>
  createVacantSlot(side, index + 1));
const realSide = (side, alive) => Array.from({ length: 5 }, (_, index) => ({
  id: side + '-real-' + (index + 1),
  side,
  position: index + 1,
  alive,
  hp: alive ? 10 : 0
}));
for (const roster of [
  [...vacantSide('ally'), ...realSide('enemy', true)],
  [...realSide('ally', true), ...vacantSide('enemy')]
]) {
  assert.throws(
    () => evaluateTerminalState({ combatants: roster }),
    error => error.code === 'ENGINE_TERMINAL_ROSTER_SIDE_MISSING'
  );
}

// A padded 5v5 roster with one genuine defeated combatant and one genuine
// survivor still resolves elimination; the remaining empty positions are
// inert and do not alter the winner or alive counts.
const paddedElimination = evaluateTerminalState({
  combatants: [
    { id: 'ally-defeated', side: 'ally', position: 1, alive: false, hp: 0 },
    ...[2, 3, 4, 5].map(position => createVacantSlot('ally', position)),
    { id: 'enemy-survivor', side: 'enemy', position: 1, alive: true, hp: 10 },
    ...[2, 3, 4, 5].map(position => createVacantSlot('enemy', position))
  ]
});
assert.deepEqual(paddedElimination, {
  terminal: true,
  reason: 'elimination',
  winnerSide: 'enemy',
  draw: false,
  outcomeKnown: true,
  aliveBySide: { ally: 0, enemy: 1 }
});

// A malformed placeholder that carries live HP cannot be reclassified as a
// real combatant or accepted as an inert vacancy.
const liveVacancy = { ...createVacantSlot('ally', 1), alive: true, hp: 1 };
assert.throws(
  () => evaluateTerminalState({ combatants: [
    liveVacancy,
    { id: 'enemy-survivor', side: 'enemy', alive: true, hp: 10 }
  ] }),
  error => error.code === 'ENGINE_TERMINAL_VACANCY_STATE_INVALID'
);

// A supplied vacancy marker is a typed contract, not a truthy flag. Reject
// string, numeric and null marker values even when the remaining row looks inert.
// An omitted vacancy marker is allowed; an explicitly present undefined
// value is malformed and must not collapse into the omitted case.
for (const slotVacant of ['true', 1, null, undefined]) {
  const malformedMarker = { ...createVacantSlot('ally', 1), slotVacant };
  assert.throws(
    () => evaluateTerminalState({ combatants: [
      malformedMarker,
      { id: 'enemy-survivor', side: 'enemy', alive: true, hp: 10 }
    ] }),
    error => error.code === 'ENGINE_TERMINAL_VACANCY_STATE_INVALID'
  );
}

// Terminal adjudication is a read-only own-data boundary. Accessors must
// never execute, inherited values are not observations, and a sparse roster
// cannot silently omit an initiative row.
{
  let getterReads = 0;
  const row = { id: 'getter-ally', alive: true, hp: 10 };
  Object.defineProperty(row, 'side', {
    enumerable: true,
    get() {
      getterReads += 1;
      throw new Error('terminal side getter must remain unobserved');
    }
  });
  assert.throws(() => evaluateTerminalState({ combatants: [
    row, { id: 'fixture-enemy', side: 'enemy', alive: true, hp: 10 }
  ] }), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID'
    && error.field === 'side');
  assert.equal(getterReads, 0);
}
{
  const inherited = Object.assign(Object.create({ side: 'ally' }), {
    id: 'inherited-ally', alive: true, hp: 10
  });
  assert.throws(() => evaluateTerminalState({ combatants: [
    inherited, { id: 'fixture-enemy', side: 'enemy', alive: true, hp: 10 }
  ] }), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID');
}
{
  let getterReads = 0;
  const input = { combatants: activeRoster };
  Object.defineProperty(input, 'matchEnded', {
    enumerable: true,
    get() {
      getterReads += 1;
      throw new Error('terminal flag getter must remain unobserved');
    }
  });
  assert.throws(() => evaluateTerminalState(input),
    error => error.code === 'ENGINE_TERMINAL_INPUT_INVALID'
      && error.field === 'matchEnded');
  assert.equal(getterReads, 0);
}
{
  let getterReads = 0;
  const rows = [
    { id: 'fixture-ally', side: 'ally', alive: true, hp: 10 },
    { id: 'fixture-enemy', side: 'enemy', alive: true, hp: 10 }
  ];
  Object.defineProperty(rows, '0', {
    enumerable: true,
    configurable: true,
    get() {
      getterReads += 1;
      throw new Error('terminal roster slot getter must remain unobserved');
    }
  });
  assert.throws(() => evaluateTerminalState({ combatants: rows }),
    error => error.code === 'ENGINE_TERMINAL_ROSTER_INPUT_INVALID');
  assert.equal(getterReads, 0);
}
{
  assert.throws(() => evaluateTerminalState({ combatants: [
    { id: 'fixture-ally', side: 'ally', alive: true, hp: 10 },
    ,
    { id: 'fixture-enemy', side: 'enemy', alive: true, hp: 10 }
  ] }), error => error.code === 'ENGINE_TERMINAL_ROSTER_INPUT_INVALID');
}
{
  let reflectionCalls = 0;
  const proxy = new Proxy({ id: 'fixture-ally', side: 'ally', alive: true, hp: 10 }, {
    getPrototypeOf() {
      reflectionCalls += 1;
      throw new Error('terminal reflection trap');
    }
  });
  assert.throws(() => evaluateTerminalState({ combatants: [
    proxy, { id: 'fixture-enemy', side: 'enemy', alive: true, hp: 10 }
  ] }), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID');
  assert.equal(reflectionCalls, 1,
    'Proxy reflection cannot be generically suppressed, but failure is normalized');
}
{
  let codeReads = 0;
  const hostileThrown = {};
  Object.defineProperty(hostileThrown, 'code', {
    enumerable: true,
    get() {
      codeReads += 1;
      throw new Error('terminal boundary must not inspect thrown error fields');
    }
  });
  const proxy = new Proxy({ id: 'fixture-ally', side: 'ally', alive: true, hp: 10 }, {
    getPrototypeOf() {
      throw hostileThrown;
    }
  });
  assert.throws(() => evaluateTerminalState({ combatants: [
    proxy, { id: 'fixture-enemy', side: 'enemy', alive: true, hp: 10 }
  ] }), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID');
  assert.equal(codeReads, 0,
    'reflection failures are normalized without reading a thrown object code getter');
}
{
  let codeReads = 0;
  const hostileThrown = {};
  Object.defineProperty(hostileThrown, 'code', {
    enumerable: false,
    get() {
      codeReads += 1;
      throw new Error('terminal boundary must not inspect thrown error fields');
    }
  });
  const sourceRows = [
    { id: 'fixture-ally', side: 'ally', alive: true, hp: 10 },
    { id: 'fixture-enemy', side: 'enemy', alive: true, hp: 10 }
  ];
  const rows = new Proxy(sourceRows, {
    getPrototypeOf() {
      throw hostileThrown;
    }
  });
  assert.throws(() => evaluateTerminalState({ combatants: rows }),
    error => error.code === 'ENGINE_TERMINAL_ROSTER_INPUT_INVALID');
  assert.equal(codeReads, 0,
    'roster reflection failures are normalized without reading a thrown object code getter');
}
{
  const revokedRecord = Proxy.revocable({ combatants: activeRoster }, {});
  revokedRecord.revoke();
  assert.throws(() => evaluateTerminalState(revokedRecord.proxy),
    error => error.code === 'ENGINE_TERMINAL_INPUT_INVALID');
}
{
  const revokedRoster = Proxy.revocable([], {});
  revokedRoster.revoke();
  assert.throws(() => evaluateTerminalState({ combatants: revokedRoster.proxy }),
    error => error.code === 'ENGINE_TERMINAL_ROSTER_INPUT_INVALID');
}

// Terminal flags are typed observations, never truthy/falsy coercions.
for (const value of ['false', 0, 1, null, undefined, {}, []]) {
  assert.throws(() => evaluateTerminalState({
    matchEnded: true,
    winnerSide: 'enemy',
    explicitDraw: value,
    combatants: activeRoster
  }), error => error.code === 'ENGINE_TERMINAL_INPUT_INVALID'
    && error.field === 'explicitDraw',
  'non-boolean explicitDraw values must not create contradictory terminal labels');
}
for (const value of ['true', 0, 1, null, undefined, {}, []]) {
  assert.throws(() => evaluateTerminalState({
    matchEnded: value,
    winnerSide: 'enemy',
    explicitDraw: false,
    combatants: activeRoster
  }), error => error.code === 'ENGINE_TERMINAL_INPUT_INVALID'
    && error.field === 'matchEnded',
  'non-boolean matchEnded values must not be coerced');
}
for (const value of [false, true, 0, 1, undefined, {}, []]) {
  assert.throws(() => evaluateTerminalState({
    matchEnded: true,
    winnerSide: value,
    explicitDraw: false,
    combatants: activeRoster
  }), error => error.code === 'ENGINE_TERMINAL_INPUT_INVALID'
    && error.field === 'winnerSide',
  'winnerSide must be a captured primitive string or null');
}
assert.equal(evaluateTerminalState({
  matchEnded: true, winnerSide: 'enemy', explicitDraw: false
}).reason, 'captured_match_terminal');
assert.equal(evaluateTerminalState({
  matchEnded: true, winnerSide: null, explicitDraw: true
}).reason, 'captured_match_draw');

// Captured terminal outcomes remain independently authoritative.
assert.equal(knownOutcome(capturedWinner).winnerSide, 'enemy');

assert.throws(() => evaluateTerminalState({ combatants: [] }),
  error => error.code === 'ENGINE_TERMINAL_ROSTER_INPUT_INVALID');
assert.throws(() => evaluateTerminalState({ combatants: null }),
  error => error.code === 'ENGINE_TERMINAL_ROSTER_INPUT_INVALID');
assert.throws(() => evaluateTerminalState({ combatants: {} }),
  error => error.code === 'ENGINE_TERMINAL_ROSTER_INPUT_INVALID');
assert.throws(() => evaluateTerminalState({}),
  error => error.code === 'ENGINE_TERMINAL_ROSTER_INPUT_INVALID');
// A confirmed captured match remains authoritative and does not require a roster.
assert.equal(evaluateTerminalState({
  matchEnded: true, winnerSide: 'enemy', explicitDraw: false
}).winnerSide, 'enemy');
for (const malformedRow of [null, 'combatant', 7, () => {}, []]) {
  assert.throws(() => evaluateTerminalState({
    combatants: [malformedRow]
  }), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID',
  'every roster entry must be a plain own-data combatant record');
}
assert.throws(() => evaluateTerminalState({
  combatants: [{ id: 'spectator', side: 'spectator', alive: true, hp: 1 }]
}), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID'
  && error.field === 'side');
assert.throws(() => evaluateTerminalState({
  combatants: [{ id: 'invalid-alive', side: 'ally', alive: 1, hp: 1 }]
}), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID'
  && error.field === 'alive');
for (const hp of [Number.NaN, -1, Infinity, '1']) {
  assert.throws(() => evaluateTerminalState({
    combatants: [{ id: 'invalid-hp', side: 'ally', alive: true, hp }]
  }), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID'
    && error.field === 'hp');
}
assert.throws(() => evaluateTerminalState({
  combatants: [{ id: 'zero-hp-alive', side: 'ally', alive: true, hp: 0 }]
}), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID');
assert.throws(() => evaluateTerminalState({
  combatants: [{ id: 'false-hp-mismatch', side: 'ally', alive: false, hp: 1 }]
}), error => error.code === 'ENGINE_TERMINAL_COMBATANT_INPUT_INVALID');

assert.throws(() => evaluateTerminalState({
  matchEnded: true,
  winnerSide: 'draw'
}), /winnerSide must be ally, enemy, null, or empty/);
assert.throws(() => evaluateTerminalState({
  matchEnded: true,
  winnerSide: 'ally',
  explicitDraw: true
}), error => error.code === 'ENGINE_TERMINAL_INPUT_INVALID'
  && error.field === 'winnerSide');

assert.throws(() => evaluateTerminalState({
  combatants: activeRoster,
  explicitDraw: true
}), error => error.code === 'ENGINE_TERMINAL_INPUT_INVALID'
  && error.field === 'explicitDraw');
assert.throws(() => evaluateTerminalState({
  combatants: activeRoster,
  matchEnded: false,
  explicitDraw: true
}), error => error.code === 'ENGINE_TERMINAL_INPUT_INVALID'
  && error.field === 'explicitDraw');
assert.equal(evaluateTerminalState({
  combatants: activeRoster,
  matchEnded: false,
  explicitDraw: false
}).terminal, false);

process.stdout.write('Plan 07 terminal predicate and terminal outcome resolver contract passed\\n');
