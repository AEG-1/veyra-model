'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const actionTransport = require('../runtime/adapters/game_client_action_transport.js');
const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const PolicyRuntime = require('../src/strategy/policy_runtime.js');

function payload() {
  return {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: 'u-1', in_match: true, alive: true, shield: 0, tokens: 10,
      advanced_resource: 0, advanced_resource_max: 100,
      skills: [{ id: 'live-skill-0', name: 'Slash', target: 'enemy', cost: 0, resource_cost: 0 }]
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: { players_by_num: {
        '1': {
          key: 'ally:1', user_id: 'u-1', alive: true, hp: 100, hp_max: 100,
          shield: 0, role: 'Warrior',
          // Keep the seven current combat-stat channels source-known so this
          // contract isolates the independent missing mechanic-state path.
          attack_core_effective: 100,
          equipment_attack: 0,
          pet_attack_contribution: 0,
          defense_core_effective: 100,
          equipment_defense: 0,
          pet_defense_contribution: 0,
          pet_defense_raw_total: 0
        }
      } },
      enemy: { players_by_num: {
        '1': {
          key: 'enemy:1', user_id: 'enemy-1', alive: true, hp: 100, hp_max: 100, shield: 0,
          defense_core_effective: 100,
          equipment_defense: 0,
          pet_defense_contribution: 0,
          pet_defense_raw_total: 0
        }
      } }
    },
    last_log_id: 12,
    new_logs: []
  };
}

function makeLegalActions(actorId, targetId) {
  const coverage = {
    evaluatedUnitIds: [targetId],
    eligibleUnitIds: [targetId],
    excludedUnits: []
  };
  const action = {
    actorId,
    targetId,
    skill: { name: 'Slash', kind: 'atk' },
    kind: 'atk',
    legalityEvidence: {
      availabilityGates: {
        cooldown: { status: 'satisfied' },
        charges: { status: 'not_applicable' },
        ultimateReadiness: { status: 'not_applicable' },
        resourceReadiness: { status: 'satisfied' },
        statusRestrictions: { status: 'satisfied' },
        modeRestrictions: { status: 'satisfied' },
        skillSpecificRestrictions: { status: 'satisfied' }
      },
      targetCoverage: coverage
    }
  };
  const actions = [action];
  actions._nativeDecisionMetadata = {
    actorId,
    runtimeInventory: {
      mode: 'decision_bound_runtime_inventory',
      evidence: { complete: true },
      skillNames: ['Slash']
    },
    skillDispositionReport: [{
      skillName: 'Slash',
      status: 'legal_candidates',
      legalActionCount: 1,
      targetCoverage: coverage
    }],
    providerCallbackBindingEchoRequired: false,
    decisionBinding: null
  };
  return actions;
}

async function main() {
  const source = payload();
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload: source,
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  const sourceBackedActor = bridge.roster.find(unit => unit.id === bridge.actorId);
  const sourceBackedTarget = bridge.roster.find(unit => unit.side === 'enemy');
  assert.equal(sourceBackedActor.currentCombatProfile.combatStatChannelsComplete, true);
  assert.equal(sourceBackedTarget.sourceFieldStates.defense_core_effective, 'number_positive');
  const legalActions = makeLegalActions(bridge.actorId, 'game-client:enemy:1');
  let submitCalls = 0;
  const result = await actionTransport.runGameClientEngineTurn({
    payload: source,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    matchId: 7001,
    sinceLogId: 12,
    engineInputProvider: () => bridge,
    legalActionsProvider: () => legalActions,
    chooseMove: ({ state, actorId, legalActions: candidates }) =>
      PolicyRuntime.chooseMechanicsMove({
        state, actorId, legalActions: candidates, luckSamples: 0
      }),
    requireDecisionBindingEcho: false,
    transport: {
      submit() {
        submitCalls += 1;
        throw new Error('an incomplete mechanic-state decision must never submit');
      }
    }
  });

  assert.equal(result.status, 'shadow_only');
  assert.equal(result.selectionStatus, 'abstain_incomplete_mechanic_state');
  assert.equal(result.chosenAction, null);
  assert.equal(result.legalActionCount, 1);
  assert.equal(result.candidateSetCoverage.status, 'complete_for_current_viewer_inventory');
  assert.equal(result.submission.status, 'disabled');
  assert.equal(result.submission.requestSent, false);
  assert.equal(result.submission.code, 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED');
  assert.equal(result.decision.selectionBlockers.some(row => row.field === 'chaosMarks'), true);
  assert.equal(result.decision.chosenAction, null);
  assert.equal(result.decision.rankedActions.length, legalActions.length);
  assert.ok(result.decision.rankedActions.every(row => row.rankingEligible === false
    && row.decisionScore === null));
  assert.equal(submitCalls, 0);
}

main().then(() => {
  process.stdout.write('Game-client incomplete mechanic-state abstention contract passed.\n');
}, error => {
  process.stderr.write((error?.stack || String(error)) + '\n');
  process.exitCode = 1;
});
