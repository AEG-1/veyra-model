'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const path = require('node:path');

const repositoryRoot = path.resolve(__dirname, '..');
global.__require = id => require(path.join(repositoryRoot, id));
global.__nativeRequire = require;
global.nativeRequire = require;

const actionTransport = require('../runtime/adapters/game_client_action_transport.js');
const originalCreateAutoPlayer = actionTransport.createGameClientAutoPlayer;
let receivedOptions = null;

actionTransport.createGameClientAutoPlayer = options => {
  receivedOptions = options;
  return {
    start() { return false; },
    stop() { return false; },
    tickNow() { return null; },
    retryCurrentTurn() { return null; },
    resetLogCursor() { return false; },
    getStatus() { return {}; }
  };
};

try {
  const api = require('../src/entry/headless_automator_entry.js');
  const hypothesisAnalysisProvider = async () => ({ scenarios: [] });
  const hypothesisChooseMove = () => ({
    chosenAction: null,
    selectionStatus: 'abstain_incomplete_mechanic_state'
  });
  const hypothesisScoreBasis = 'r267_per_world_strategic_move_reference';

  const agent = api.createVeyraHeadlessAutomator({
    matchId: 7001,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    engineInputProvider() { return null; },
    legalActionsProvider() { return []; },
    transport: {
      readBattleState() {},
      submit() {},
      reconcileFreshState() { return null; }
    },
    hypothesisAnalysisProvider,
    hypothesisChooseMove,
    hypothesisScoreBasis
  });

  assert.strictEqual(receivedOptions.hypothesisAnalysisProvider, hypothesisAnalysisProvider,
    'the headless entry must forward the mechanics-world hypothesis provider');
  assert.strictEqual(receivedOptions.hypothesisChooseMove, hypothesisChooseMove,
    'the headless entry must forward the per-world Strategic Move scorer');
  assert.equal(receivedOptions.hypothesisScoreBasis, hypothesisScoreBasis,
    'the headless entry must retain the scorer identity/basis');
  assert.equal(agent.product, 'headless_pvp_automator');

  // Omission must preserve the underlying auto-player defaults rather than
  // manufacturing a new provider or changing the baseline policy.
  receivedOptions = null;
  api.createVeyraHeadlessAutomator({
    matchId: 7002,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    engineInputProvider() { return null; },
    legalActionsProvider() { return []; },
    transport: {
      readBattleState() {},
      submit() {},
      reconcileFreshState() { return null; }
    }
  });
  assert.equal(receivedOptions.hypothesisAnalysisProvider, undefined);
  assert.equal(receivedOptions.hypothesisChooseMove, undefined);
  assert.equal(receivedOptions.hypothesisScoreBasis, undefined);
} finally {
  actionTransport.createGameClientAutoPlayer = originalCreateAutoPlayer;
}

console.log('headless R825 hypothesis consumer option forwarding passed');
