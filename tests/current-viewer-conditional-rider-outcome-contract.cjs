'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const R420 = require('../src/actions/current_viewer_skill_descriptor_metadata.js');
const CurrentViewerActionProvider = require('../src/actions/current_viewer_native_legal_action_provider.js');
const ActionTransport = require('../runtime/adapters/game_client_action_transport.js');
const PolicyRuntime = require('../src/strategy/policy_runtime.js');

function currentViewerFixture({
  skillName, className, role, resourceName, resource, resourceCost = 0, requiresFullResource = 0,
  skillCost
}) {
  const payload = {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: 'u-1', in_match: true, alive: true, tokens: 40,
      advanced_resource: resource, advanced_resource_max: 100,
      skills: [{
        id: 'live-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: skillName,
        type: 'atk',
        target: 'enemy',
        cost: skillCost,
        resource_cost: resourceCost,
        requires_full_resource: requiresFullResource
      }]
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: { ally: { players_by_num: {} }, enemy: { players_by_num: {} } },
    last_log_id: 12,
    new_logs: []
  };
  for (let slot = 1; slot <= 5; slot += 1) {
    payload.teams.ally.players_by_num[String(slot)] = {
      key: 'ally:' + slot,
      ...(slot === 1 ? { user_id: 'u-1' } : {}),
      alive: true,
      hp: 100,
      hp_max: 100,
      shield: 0,
      role: slot === 1 ? role : 'Warrior',
      advanced_class_name: slot === 1 ? className : 'Warrior',
      ...(slot === 1 ? {
        tokens: 40, tokens_max: 40,
        advanced_resource: resource, advanced_resource_max: 100,
        advanced_resource_name: resourceName
      } : {})
    };
    payload.teams.enemy.players_by_num[String(slot)] = {
      key: 'enemy:' + slot,
      alive: true,
      hp: 100,
      hp_max: 100,
      shield: 0,
      role: 'Warrior',
      advanced_class_name: 'Warrior'
    };
  }

  const state = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const root = {
    matchId: state.match.matchId,
    lastLogId: state.stream.lastLogId,
    turnNo: state.match.turnNo,
    actorBattleKey: state.turn.key,
    viewerUserId: state.me.userId,
    viewerSide: state.turn.side
  };
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload, pageUserId: 'u-1', myBattleSide: 'ally'
  });
  const descriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({
    ...root,
    pageUserId: 'u-1',
    pageUserIdType: state.decision.pageUserIdType,
    skills: state.me.skills
  });
  const legalProvider = CurrentViewerActionProvider.createCurrentViewerNativeLegalActionProvider();
  const providerContext = {
    ...bridge.context,
    gameClientState: payload,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: bridge.actorBattleKey,
    gameClientActorId: bridge.actorId,
    gameClientActorUserId: 'u-1',
    gameClientPageUserId: 'u-1',
    gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
    gameClientIsSoloBattle: false,
    rootConstruction: root,
    currentViewerSkillDescriptorBinding: descriptorBinding
  };
  return { payload, state, bridge, legalProvider, providerContext };
}

async function main() {
  const cases = [
    {
      skillName: 'Spellbreaker Cut', className: 'Magic Knight', role: 'Mage',
      resourceName: 'Runic Energy', resource: 0, skillCost: 8,
      reasonCode: 'spellbreaker_cut_outcome_unresolved',
      unresolvedInputs: ['eventTimeSpellbreakerCutBonusAppliedOutcome']
    },
    {
      skillName: 'Blessed Recovery', className: 'Saint', role: 'Cleric',
      resourceName: 'Grace', resource: 0, skillCost: 8,
      reasonCode: 'blessed_recovery_outcome_unresolved',
      unresolvedInputs: ['eventTimeBlessedRecoveryCleanseAndAppliedHealOutcome']
    },
    {
      skillName: 'Heaven Mercy', className: 'Saint', role: 'Cleric',
      resourceName: 'Grace', resource: 100, resourceCost: 0, requiresFullResource: 1, skillCost: 15,
      reasonCode: 'heaven_mercy_outcome_unresolved',
      unresolvedInputs: ['completeRecipientHealAmounts', 'healMultiplierAndApplicationTiming']
    }
  ];

  for (const row of cases) {
    const fixture = currentViewerFixture(row);
    const legalActions = fixture.legalProvider(
      fixture.bridge.roster, fixture.bridge.actorId, fixture.providerContext
    );
    assert.equal(legalActions.length, 5,
      row.skillName + ': all five source-typed, same-side enemy targets remain legal candidates');
    assert.equal(legalActions.every(action => action.skill.name === row.skillName), true);
    assert.equal(legalActions.every(action => action.outcomeStatus === 'unresolved'), true,
      row.skillName + ': missing conditional-rider outcome is kept distinct from action legality');
    assert.equal(legalActions.every(action => action.outcomeReasonCode === row.reasonCode), true);
    assert.equal(legalActions.every(action => JSON.stringify(action.outcomeUnresolvedInputs)
      === JSON.stringify(row.unresolvedInputs)), true);
    assert.equal(legalActions.every(action => action.riderOutcomes == null), true,
      row.skillName + ': no missing rider result or heal amount is synthesized');

    const disposition = legalActions._nativeDecisionMetadata.skillDispositionReport
      .find(item => item.skillName === row.skillName);
    assert.equal(disposition.status, 'legal_candidates_outcome_unresolved');
    assert.equal(disposition.reasonCode, row.reasonCode);
    assert.equal(disposition.legalActionCount, 5);
    assert.equal(disposition.outcomeStatus, 'unresolved');
    const hypotheses = disposition.outcomeHypotheses;
    assert.equal(hypotheses.schema, 'veyra.r445.conditional_attack_outcome_hypotheses.v1');
    assert.equal(hypotheses.probabilitiesAssigned, false);
    assert.equal(hypotheses.options.length, 2);
    assert.deepEqual(hypotheses.unresolvedInputs, row.unresolvedInputs);
    assert.equal(hypotheses.options.some(option => Object.prototype.hasOwnProperty.call(option, 'probability')), false);
    if (row.skillName === 'Spellbreaker Cut') {
      assert.equal(hypotheses.status, 'bounded_symbolic_not_scored');
      assert.equal(hypotheses.options.find(option => option.id === 'bonus_applied')?.bonusWhenBuffRemoved, 0.5);
    } else if (row.skillName === 'Blessed Recovery') {
      assert.equal(hypotheses.status, 'symbolic_numeric_outcome_unbounded');
      assert.equal(hypotheses.options.every(option => typeof option.recipientHealAmounts === 'string'
        || option.recipientHealAmounts === undefined), true);
    } else {
      assert.equal(hypotheses.status, 'numeric_outcome_unbounded');
      assert.equal(hypotheses.options.find(option => option.id === 'heal_application_unbounded')
        ?.casterHealApplied, 'unknown_positive_amount');
    }
    assert.deepEqual(disposition.outcomeUnresolvedInputs, row.unresolvedInputs);
    assert.deepEqual(disposition.envelopeRejections, [],
      row.skillName + ': outcome uncertainty is not mislabeled as target/availability rejection');

    const decision = PolicyRuntime.chooseMechanicsMove({
      state: { combatants: fixture.bridge.roster },
      actorId: fixture.bridge.actorId,
      legalActions,
      luckSamples: 0
    });
    assert.equal(decision.selectionStatus, 'abstain_unresolved_action_outcomes');
    assert.equal(decision.chosenAction, null);
    assert.equal(decision.chosenScore, null);
    assert.equal(decision.rankedActions.length, 5);
    assert.equal(decision.rankedActions.every(action => action.decisionScore === null), true);
    assert.equal(decision.selectionBlockers.length, 5);
    assert.equal(decision.selectionBlockers.every(item => item.reasonCode === row.reasonCode), true);

    let submitCalls = 0;
    const transportResult = await ActionTransport.runGameClientEngineTurn({
      payload: fixture.payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 12,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload, pageUserId, myBattleSide }) =>
        gameClientState.buildGameClientNativeEngineInput({ payload, pageUserId, myBattleSide }),
      legalActionsProvider: (roster, actorId, context) =>
        fixture.legalProvider(roster, actorId, context),
      chooseMove: input => PolicyRuntime.chooseMechanicsMove({ ...input, luckSamples: 0 }),
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('unresolved conditional rider outcomes must be withheld before submission');
        }
      }
    });
    assert.equal(transportResult.status, 'shadow_only');
    assert.equal(transportResult.legalActionCount, 5);
    assert.equal(transportResult.selectionStatus, 'abstain_unresolved_action_outcomes');
    assert.equal(transportResult.chosenAction, null);
    assert.equal(transportResult.submission.requestSent, false);
    assert.equal(submitCalls, 0);
  }

  console.log('R445 conditional rider outcome contract passed: Spellbreaker Cut, Blessed Recovery and Heaven Mercy retain all independently legal targets but never rank or submit with missing event-time outcome evidence.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
