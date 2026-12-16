'use strict';

// R552: exercise the maintained R244 -> R385 -> R423 -> R447 current-viewer
// pipeline for the narrowly captured Judgment Bash/Oath resource scopes.
// These source-shaped fixtures test the integration contract; they are not
// historical captures, backend acceptance evidence, or R509 Tier-0 receipts.
require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const path = require('node:path');

const repositoryRoot = path.resolve(__dirname, '..');
global.__require = moduleId => require(path.join(repositoryRoot, moduleId));
global.__nativeRequire = require;

const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const actionTransport = require('../runtime/adapters/game_client_action_transport.js');
const R420 = require('../src/actions/current_viewer_skill_descriptor_metadata.js');
const CurrentViewerLegalActions = require('../src/actions/current_viewer_native_legal_action_provider.js');

const PAGE_USER_ID = 'r552-viewer-1';
const MATCH_ID = 7001;
const TURN_NO = 4;
const LAST_LOG_ID = 12;
const ACTOR_KEY = 'ally:1';
const SKILL_NAME = 'Judgment Bash';

function battlePayload({ sideSize = 1, advancedResource = 0, advancedResourceName = 'Oath', advancedResourceMax = 100 } = {}) {
  const allyPlayers = {};
  const enemyPlayers = {};

  for (let slot = 1; slot <= sideSize; slot += 1) {
    const allyKey = 'ally:' + slot;
    const enemyKey = 'enemy:' + slot;
    const isViewer = slot === 1;
    allyPlayers[String(slot)] = {
      key: allyKey,
      user_id: isViewer ? PAGE_USER_ID : 'ally-user-' + slot,
      alive: true,
      hp: 100,
      hp_max: 100,
      role: isViewer ? 'Paladin' : 'Warrior',
      advanced_class_name: isViewer ? 'Paladin' : 'Warrior',
      ...(isViewer ? {
        tokens: 40,
        tokens_max: 100,
        advanced_resource: advancedResource,
        advanced_resource_max: advancedResourceMax,
        advanced_resource_name: advancedResourceName
      } : {})
    };
    enemyPlayers[String(slot)] = {
      key: enemyKey,
      user_id: 'enemy-user-' + slot,
      alive: true,
      hp: 100,
      hp_max: 100,
      role: 'Warrior',
      advanced_class_name: 'Warrior'
    };
  }

  return {
    ok: true,
    season_match: { id: MATCH_ID },
    match_id: MATCH_ID,
    match: { match_id: MATCH_ID, turn_no: TURN_NO, ended: false },
    me: {
      user_id: PAGE_USER_ID,
      in_match: true,
      alive: true,
      tokens: 40,
      advanced_resource: advancedResource,
      advanced_resource_max: advancedResourceMax,
      advanced_resource_name: advancedResourceName,
      skills: [{
        id: 'live-judgment-bash-1',
        name: SKILL_NAME,
        target: 'enemy',
        cost: 5,
        resource_cost: 0,
        requires_full_resource: 0
      }]
    },
    turn: { user_id: PAGE_USER_ID, side: 'ally', key: ACTOR_KEY },
    teams: {
      ally: { players_by_num: allyPlayers },
      enemy: { players_by_num: enemyPlayers }
    },
    last_log_id: LAST_LOG_ID,
    new_logs: []
  };
}

function evaluateCurrentViewerCandidates(payload) {
  const normalized = gameClientState.normalizeGameClientBattleState(payload, {
    myBattleSide: 'ally',
    pageUserId: PAGE_USER_ID
  });
  const engineInput = gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: PAGE_USER_ID,
    myBattleSide: 'ally'
  });
  const rootConstruction = Object.freeze({
    matchId: String(payload.match?.match_id ?? payload.match_id),
    lastLogId: Number(payload.last_log_id),
    turnNo: Number(payload.match.turn_no),
    actorBattleKey: normalized.turn.key,
    viewerUserId: normalized.me.userId,
    viewerSide: normalized.turn.side,
    pageUserId: String(PAGE_USER_ID),
    pageUserIdType: typeof PAGE_USER_ID
  });
  const currentViewerSkillDescriptorBinding =
    R420.createCurrentViewerSkillDescriptorBinding({
      ...rootConstruction,
      skills: normalized.me.skills.map(skill => ({
        id: skill.id,
        name: skill.name,
        targetType: skill.targetType,
        tokenCost: skill.tokenCost,
        resourceCost: skill.resourceCost,
        requiresFullResource: skill.requiresFullResource,
        descriptorMetadata: skill.descriptorMetadata
      }))
    });

  const context = {
    ...(engineInput.context || {}),
    rootConstruction,
    currentViewerSkillDescriptorBinding,
    gameClientState: payload,
    gameClientActorId: engineInput.actorId,
    gameClientActorUserId: String(payload.me.user_id),
    gameClientActorBattleKey: engineInput.actorBattleKey,
    gameClientNativeIdToBattleKey: engineInput.nativeIdToBattleKey,
    gameClientBattleSide: 'ally',
    gameClientPageUserId: PAGE_USER_ID
  };
  const legalActions = CurrentViewerLegalActions
    .createCurrentViewerNativeLegalActionProvider()(
      engineInput.roster, engineInput.actorId, context
    );
  return {
    engineInput,
    legalActions,
    metadata: legalActions._nativeDecisionMetadata
  };
}

function assertUnresolvedJudgmentBashScope(payload, label, expectedInput = 'R188R190ExactJudgmentBashModeResourceScope', expectedReasonCode = 'action_envelope_input_unknown') {
  const result = evaluateCurrentViewerCandidates(payload);
  assert.equal(result.legalActions.length, 0, label + ': unsupported scope must not emit a candidate');
  assert.ok(result.metadata, label + ': native disposition diagnostics must be retained');
  const row = result.metadata.skillDispositionReport.find(entry => entry.skillName === SKILL_NAME);
  assert.ok(row, label + ': Judgment Bash disposition must be present');
  assert.equal(row.status, 'unresolved', label + ': incomplete input must remain unresolved');
  assert.equal(row.reasonCode, expectedReasonCode);
  if (expectedReasonCode === 'unknown_availability_gate') {
    assert.ok(row.unresolvedGates.includes(expectedInput),
      label + ': the unknown availability gate must be named');
    assert.equal(row.evidence.gates[expectedInput].status, 'unknown');
  } else {
    assert.ok(row.unresolvedInputs.includes(expectedInput),
      label + ': the exact unsupported input must be named');
  }
}

function testSourceBoundSoloAndTeamCandidates() {
  const solo = evaluateCurrentViewerCandidates(battlePayload({
    sideSize: 1,
    advancedResource: 0
  }));
  assert.equal(solo.metadata.runtimeInventory.mode, 'decision_bound_runtime_inventory');
  assert.equal(solo.metadata.providerCallbackBindingEchoRequired, true);
  assert.deepEqual(solo.metadata.runtimeInventory.skillNames, [SKILL_NAME]);
  assert.equal(solo.legalActions.length, 1);

  const soloDisposition = solo.metadata.skillDispositionReport.find(row => row.skillName === SKILL_NAME);
  assert.equal(soloDisposition.status, 'legal_candidates');
  assert.equal(soloDisposition.legalActionCount, 1);
  assert.equal(soloDisposition.targetCoverage.evaluatedUnitIds.length, 2);
  assert.equal(soloDisposition.targetCoverage.eligibleUnitIds.length, 1);
  assert.equal(soloDisposition.targetCoverage.excludedUnits.length, 1);

  const soloAction = solo.legalActions[0];
  const soloTargetId = soloAction.targetId;
  assert.equal(solo.engineInput.nativeIdToBattleKey[soloTargetId], 'enemy:1');
  assert.equal(soloAction.skill.name, SKILL_NAME);
  assert.equal(soloAction.skill.cost, 5);
  assert.equal(soloAction.turnBonus, 1);
  assert.equal(soloAction.resourceTransition, null);
  assert.equal(soloAction.tokenTransition.cost, 5);
  assert.equal(soloAction.tokenTransition.gain, 0);
  assert.equal(soloAction.tokenTransition.max, 100);
  assert.equal(soloAction.legalityEvidence.availabilityGates.modeRestrictions.status, 'satisfied');
  assert.match(String(soloAction.legalityEvidence.resourceTransition), /R188\/R190/);

  // R190 is a distinct 5v5 rule. Exercise every observed pre-action Oath
  // value (25/50/75/100), keeping the 1v1 zero-meter exception separate.
  for (const advancedResource of [25, 50, 75, 100]) {
    const team = evaluateCurrentViewerCandidates(battlePayload({
      sideSize: 5,
      advancedResource
    }));
    assert.equal(team.engineInput.context.mode, 'team');
    assert.equal(team.legalActions.length, 5);
    const teamDisposition = team.metadata.skillDispositionReport.find(row => row.skillName === SKILL_NAME);
    assert.equal(teamDisposition.status, 'legal_candidates');
    assert.equal(teamDisposition.legalActionCount, 5);
    assert.equal(teamDisposition.targetCoverage.eligibleUnitIds.length, 5);
    assert.ok(team.legalActions.every(action => action.resourceTransition === null),
      'R190 proves readiness values, not a post-action Oath transition');
    assert.ok(team.legalActions.every(action => action.tokenTransition.cost === 5));
  }
}

function testUnsupportedResourceValuesRemainUnresolved() {
  assertUnresolvedJudgmentBashScope(battlePayload({
    sideSize: 1,
    advancedResource: 25
  }), 'solo 1v1 at 25/100');

  assertUnresolvedJudgmentBashScope(battlePayload({
    sideSize: 1,
    advancedResource: 0,
    advancedResourceMax: 90
  }), 'solo 1v1 at 0/90', 'R188R190ExactJudgmentBashModeResourceScope');

  assertUnresolvedJudgmentBashScope(battlePayload({
    sideSize: 5,
    advancedResource: 0
  }), 'team 5v5 at 0/100');

  // Only the four values observed in R190 are supported on this 5v5 path.
  for (const advancedResource of [1, 24, 26, 49, 51, 74, 76, 99]) {
    assertUnresolvedJudgmentBashScope(battlePayload({
      sideSize: 5,
      advancedResource
    }), 'team 5v5 at unsupported ' + advancedResource + '/100');
  }
  assertUnresolvedJudgmentBashScope(battlePayload({
    sideSize: 5,
    advancedResource: 25,
    advancedResourceName: 'Zeal'
  }), 'team 5v5 with non-Oath resource');
  assertUnresolvedJudgmentBashScope(battlePayload({
    sideSize: 5,
    advancedResource: 25,
    advancedResourceMax: 90
  }), 'team 5v5 with non-100 resource maximum', 'actor.resourceMax');
  assertUnresolvedJudgmentBashScope(battlePayload({
    sideSize: 4,
    advancedResource: 25
  }), '4v4 with R190 resource value', 'modeRestrictions', 'unknown_availability_gate');
}

async function testTransportKeepsTheReleaseLockClosed() {
  const payload = battlePayload({ sideSize: 1, advancedResource: 0 });
  let submitCalls = 0;

  const result = await actionTransport.runGameClientEngineTurn({
    payload,
    pageUserId: PAGE_USER_ID,
    myBattleSide: 'ally',
    matchId: MATCH_ID,
    lastLogId: LAST_LOG_ID,
    sinceLogId: LAST_LOG_ID,
    expectedTurnNo: TURN_NO,
    engineInputProvider: ({ payload: state, pageUserId, myBattleSide }) =>
      gameClientState.buildGameClientNativeEngineInput({
        payload: state,
        pageUserId,
        myBattleSide
      }),
    legalActionsProvider: CurrentViewerLegalActions.createCurrentViewerNativeLegalActionProvider(),
    chooseMove: ({ legalActions }) => ({
      selectionStatus: 'selected',
      chosenAction: legalActions[0],
      chosenScore: 0,
      rankedActions: legalActions.map((action, index) => ({ action, rank: index + 1, score: 0 })),
      selectionBlockers: []
    }),
    transport: {
      submit() {
        submitCalls += 1;
        throw new Error('the closed production release lock must prevent transport submission');
      }
    }
  });

  assert.equal(result.status, 'shadow_only');
  assert.equal(result.legalActionCount, 1);
  assert.equal(result.candidateSetCoverage.status, 'complete_for_current_viewer_inventory');
  assert.equal(result.chosenAction.skill.name, SKILL_NAME);
  assert.equal(result.submission.status, 'disabled');
  assert.equal(result.submission.requestSent, false);
  assert.equal(submitCalls, 0, 'candidate generation must not bypass the production submission lock');
}

async function main() {
  testSourceBoundSoloAndTeamCandidates();
  testUnsupportedResourceValuesRemainUnresolved();
  await testTransportKeepsTheReleaseLockClosed();
  process.stdout.write('R552 current-viewer Judgment Bash solo/team candidate contract passed\n');
}

main().catch(error => {
  process.stderr.write((error && error.stack) || String(error));
  process.exitCode = 1;
});
