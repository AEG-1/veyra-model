'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const Runner = require('../training/pipeline/engine_selfplay_runner.js');

{
  const error = new Error('branch fixture:simultaneous reached a terminal state with an unknown or contradictory outcome');
  error.code = 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN';
  error.terminalReason = 'simultaneous_elimination';
  error.actionCount = 17;
  error.aliveBySide = { ally: 0, enemy: 0 };

  assert.deepEqual(Runner.buildTerminalBlockerDiagnostic(error), {
    schema: 'veyra.engine_selfplay.terminal_blocker_diagnostic.v1',
    disposition: 'unknown_terminal_outcome_not_scored',
    outcome: { winnerSide: null, draw: null, outcomeKnown: false },
    terminalReason: 'simultaneous_elimination',
    actionCount: 17,
    aliveBySide: { ally: 0, enemy: 0 }
  });
}

{
  const error = new Error('known terminal result is not eligible for unknown diagnostic');
  error.code = 'COUNTERFACTUAL_TERMINAL_OUTCOME_KNOWN';
  error.terminalReason = 'elimination';
  assert.equal(Runner.buildTerminalBlockerDiagnostic(error), null);
  assert.equal(Runner.buildTerminalBlockerDiagnostic(new Error('ordinary provider block')), null);
  assert.equal(Runner.buildTerminalBlockerDiagnostic(null), null);
}

{
  let getterReads = 0;
  const error = new Error('accessor-backed terminal error');
  Object.defineProperty(error, 'code', {
    enumerable: true,
    get() {
      getterReads += 1;
      return 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN';
    }
  });
  assert.equal(Runner.buildTerminalBlockerDiagnostic(error), null);
  assert.equal(getterReads, 0, 'error code accessors are not invoked');
}

{
  let reasonReads = 0;
  let countReads = 0;
  let aliveReads = 0;
  const alive = {};
  Object.defineProperty(alive, 'ally', {
    enumerable: true,
    get() {
      aliveReads += 1;
      return 0;
    }
  });
  Object.defineProperty(alive, 'enemy', { enumerable: true, value: 0 });

  const error = new Error('invalid diagnostic accessors');
  Object.defineProperty(error, 'code', {
    enumerable: true, value: 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN'
  });
  Object.defineProperty(error, 'terminalReason', {
    enumerable: true,
    get() {
      reasonReads += 1;
      return 'simultaneous_elimination';
    }
  });
  Object.defineProperty(error, 'actionCount', {
    enumerable: true,
    get() {
      countReads += 1;
      return 1;
    }
  });
  Object.defineProperty(error, 'aliveBySide', { enumerable: true, value: alive });

  assert.deepEqual(Runner.buildTerminalBlockerDiagnostic(error), {
    schema: 'veyra.engine_selfplay.terminal_blocker_diagnostic.v1',
    disposition: 'unknown_terminal_outcome_not_scored',
    outcome: { winnerSide: null, draw: null, outcomeKnown: false }
  });
  assert.equal(reasonReads, 0, 'terminal reason accessors are not invoked');
  assert.equal(countReads, 0, 'action count accessors are not invoked');
  assert.equal(aliveReads, 0, 'alive-by-side accessors are not invoked');
}

{
  let descriptorReads = 0;
  const hostile = new Proxy({ code: 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN' }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'code') {
        descriptorReads += 1;
        throw new Error('hostile diagnostic descriptor trap');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.equal(Runner.buildTerminalBlockerDiagnostic(hostile), null);
  assert.equal(descriptorReads, 1, 'descriptor trap failures are contained');
}

{
  const error = new Error('malformed terminal summary');
  error.code = 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN';
  error.terminalReason = 'x'.repeat(129);
  error.actionCount = -1;
  error.aliveBySide = { ally: 0, enemy: Number.MAX_SAFE_INTEGER + 1 };
  assert.deepEqual(Runner.buildTerminalBlockerDiagnostic(error), {
    schema: 'veyra.engine_selfplay.terminal_blocker_diagnostic.v1',
    disposition: 'unknown_terminal_outcome_not_scored',
    outcome: { winnerSide: null, draw: null, outcomeKnown: false }
  });
}


// Both tournament catch paths must retain a blocked match when a thrown error
// exposes accessor-backed code/message fields. They must neither invoke the
// getters nor allow the secondary receipt projection to escape the catch.
{
  const Effects = require('../src/core/effects.js');
  const makeCombatant = (id, side) => Effects.makeCombatant({
    id, side, class: 'Warrior', maxHP: 100, hp: 100, shield: 0,
    resource: 0, resourceMax: 100, advancedResourceName: 'Rage',
    tokens: 40, tokensMax: 40, attackCore: 100, attackEquipment: 0,
    petAttackContribution: 0, defenseCore: 100, defenseEquipment: 0,
    petDefenseContribution: 0, petDefenseRaw: 0, critChance: 0,
    critMultiplier: 2, retaliationCritChance: 0, retaliationCritMultiplier: 2,
    evadeChance: 0, armorPenBuff: 0,
    miracleThreadHealCut: 0, oathShieldCooldown: 0
  });
  const scenario = {
    scenarioId: 'terminal-blocker-accessor-catch',
    initialStateCluster: 'terminal-blocker-accessor-cluster',
    sourceMatchId: 'terminal-blocker-accessor-fixture',
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 200,
    scenarioStartedAtMs: 110,
    randomSeed: 912340,
    initialActorId: 'blocked-ally',
    initiativeOrder: ['blocked-ally', 'blocked-enemy'],
    syntheticOnly: true,
    initialState: [
      makeCombatant('blocked-ally', 'ally'),
      makeCombatant('blocked-enemy', 'enemy')
    ]
  };
  const makeError = () => {
    let codeReads = 0;
    let messageReads = 0;
    const error = new Error('initial-message');
    Object.defineProperty(error, 'code', {
      configurable: true,
      get() {
        codeReads += 1;
        throw new Error('code getter must remain unobserved');
      }
    });
    Object.defineProperty(error, 'message', {
      configurable: true,
      get() {
        messageReads += 1;
        throw new Error('message getter must remain unobserved');
      }
    });
    return { error, reads: () => ({ codeReads, messageReads }) };
  };
  const policy = id => ({
    id,
    version: 'fixture-v1',
    configSha256: 'a'.repeat(64),
    selectAction: input => input.candidates[0].handle
  });
  const legalActionProviderId = 'terminal-blocker-hostile-error-provider';
  const legalActionProviderConfigHash = 'b'.repeat(64);

  for (const tournament of [
    Runner.runSelfPlayTournament,
    Runner.runRoundRobinSelfPlayTournament
  ]) {
    const tracked = makeError();
    const output = tournament === Runner.runSelfPlayTournament
      ? tournament({
        scenarios: [scenario],
        policies: { A: policy('terminal-blocker-policy-a'), B: policy('terminal-blocker-policy-b') },
        legalActionsProvider: () => { throw tracked.error; },
        legalActionProviderId,
        legalActionProviderConfigHash,
        maxPlies: 2,
        maxPairs: 1
      })
      : tournament({
        scenarios: [scenario],
        policies: [policy('terminal-blocker-policy-a'), policy('terminal-blocker-policy-b')],
        legalActionsProvider: () => { throw tracked.error; },
        legalActionProviderId,
        legalActionProviderConfigHash,
        maxPlies: 2,
        maxPairs: 2
      });
    assert.equal(output.blockedMatches.length, 1,
      'the hostile error remains a blocked match instead of escaping the tournament catch');
    assert.equal(output.blockedMatches[0].code, 'ENGINE_SELF_PLAY_BLOCKED');
    assert.equal(output.blockedMatches[0].message,
      'self-play match blocked; error message unavailable');
    assert.deepEqual(tracked.reads(), { codeReads: 0, messageReads: 0 });
  }
}

console.log('Self-play terminal blocker diagnostic contract passed: explicit unknown outcome and exact terminal facts persist without getter execution or winner inference.');
