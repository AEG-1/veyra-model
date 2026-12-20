'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const path = require('node:path');
const repositoryRoot = path.resolve(__dirname, '..');
global.__require = id => require(path.join(repositoryRoot, id));
global.__nativeRequire = require;
global.nativeRequire = require;

const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const SourceResponseIdentity = require('../runtime/adapters/source_response_identity.js');
const DescriptorMetadata = require('../src/actions/current_viewer_skill_descriptor_metadata.js');
const LiveHypothesis = require('../src/strategy/live_hypothesis_decision.js');
const ModeRankings = require('../src/strategy/current_viewer_readiness_rankings.js');

function battlePayload(rosterSize, modeFields = {}) {
  const allies = {};
  const enemies = {};
  const allyCount = rosterSize === 'team' ? 5 : rosterSize === 'unclassified' ? 3 : 1;
  const enemyCount = allyCount;
  for (let slot = 1; slot <= allyCount; slot += 1) {
    allies[String(slot)] = {
      key: 'ally:' + slot,
      ...(slot === 1 ? { user_id: 'u-1' } : { user_id: 'ally-' + slot }),
      alive: true,
      hp: 100,
      hp_max: 100,
      shield: 0,
      tokens: 40,
      tokens_max: 40,
      advanced_resource: 0,
      advanced_resource_max: 100,
      advanced_resource_name: 'Rage',
      advanced_class_name: 'Warrior',
      role: 'Warrior'
    };
  }
  for (let slot = 1; slot <= enemyCount; slot += 1) {
    enemies[String(slot)] = {
      key: 'enemy:' + slot,
      user_id: 'enemy-' + slot,
      alive: true,
      hp: 100,
      hp_max: 100,
      shield: 0,
      advanced_class_name: 'Warrior',
      role: 'Warrior'
    };
  }
  const skills = [
    {
      id: 'live-slash',
      name: 'Slash',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0,
      ...modeFields.slash
    },
    {
      id: 'live-fireball',
      name: 'Fireball',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: 0,
      ...modeFields.fireball
    }
  ];
  return {
    ok: true,
    season_match: { id: 7001 },
    match_id: 7001,
    match: { match_id: 7001, turn_no: 4, ended: false },
    me: {
      user_id: 'u-1',
      in_match: true,
      alive: true,
      tokens: 40,
      advanced_resource: 0,
      advanced_resource_max: 100,
      skills
    },
    turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
    teams: {
      ally: { players_by_num: allies },
      enemy: { players_by_num: enemies }
    },
    last_log_id: 12,
    new_logs: []
  };
}

function createFixture(rosterSize = 'solo', modeFields = {}) {
  const payload = battlePayload(rosterSize, modeFields);
  const normalized = gameClientState.normalizeGameClientBattleState(payload, {
    pageUserId: 'u-1',
    myBattleSide: 'ally'
  });
  gameClientState.freezeNormalizedR244State(normalized);
  assert.equal(
    SourceResponseIdentity.registerPreCallbackNormalizedR244State(normalized, payload),
    true,
    'the fixture registers one immutable normalized snapshot for this response'
  );
  const bridge = gameClientState.buildGameClientNativeEngineInput({
    payload,
    pageUserId: 'u-1',
    myBattleSide: 'ally',
    normalizedState: normalized
  });
  const actor = bridge.roster.find(unit => unit.id === bridge.actorId);
  assert.ok(actor, 'the normalized current-viewer actor is in the Native roster');
  const profileDescriptor = Object.getOwnPropertyDescriptor(actor, 'currentCombatProfile');
  assert.ok(profileDescriptor && Object.prototype.hasOwnProperty.call(profileDescriptor, 'value')
    && profileDescriptor.value && typeof profileDescriptor.value === 'object',
  'the adapter emitted the current-viewer combat profile as own data');
  const profileBinding = gameClientState.readNativeR244CurrentViewerProfileBinding(
    actor, profileDescriptor.value
  );
  assert.ok(profileBinding, 'the adapter issued a private exact-response actor/profile capability');
  assert.equal(profileBinding.sourceResponseIdentity,
    SourceResponseIdentity.getNormalizedR244SourceResponseIdentity(normalized));
  return { payload, normalized, bridge, actor, profileBinding };
}

function createAction(fixture, skillName, targetId) {
  const { payload, normalized, bridge } = fixture;
  const descriptorBinding = DescriptorMetadata.createCurrentViewerSkillDescriptorBinding({
    matchId: normalized.match.matchId,
    lastLogId: normalized.stream.lastLogId,
    turnNo: normalized.match.turnNo,
    actorBattleKey: normalized.turn.key,
    viewerUserId: normalized.me.userId,
    viewerSide: normalized.turn.side,
    pageUserId: 'u-1',
    pageUserIdType: 'string',
    skills: payload.me.skills.map((skill, index) => ({
      id: skill.id,
      name: skill.name,
      targetType: skill.target,
      tokenCost: null,
      resourceCost: null,
      requiresFullResource: false,
      descriptorMetadata: DescriptorMetadata.normalizeDescriptorMetadata(skill, index)
    }))
  });
  const context = {
    rootConstruction: {
      matchId: normalized.match.matchId,
      lastLogId: normalized.stream.lastLogId,
      turnNo: normalized.match.turnNo,
      actorBattleKey: normalized.turn.key,
      viewerUserId: normalized.me.userId,
      viewerSide: normalized.turn.side,
      pageUserId: 'u-1',
      pageUserIdType: 'string'
    },
    currentViewerSkillDescriptorBinding: descriptorBinding,
    gameClientState: payload,
    gameClientNormalizedState: normalized,
    gameClientNativeIdToBattleKey: bridge.nativeIdToBattleKey,
    gameClientBattleSide: 'ally',
    gameClientActorBattleKey: bridge.actorBattleKey,
    gameClientActorId: bridge.actorId,
    gameClientActorUserId: 'u-1',
    gameClientPageUserId: 'u-1'
  };
  const resolved = DescriptorMetadata.resolveCurrentViewerSkillDescriptorBinding(
    context, bridge.actorId, skillName
  );
  assert.ok(resolved, 'the exact response/actor/skill descriptor resolves');
  const action = {
    actorId: bridge.actorId,
    skill: { name: skillName },
    targetId,
    kind: 'attack',
    currentViewerSkillDescriptor: resolved
  };
  // This is the same capability transfer used by NativeActionCatalog. The
  // private reader must consult the issued action object, never its JSON clone.
  DescriptorMetadata.copyCurrentViewerSkillReadinessCapability(resolved, action);
  return action;
}

function modeAnalysis(actions) {
  return {
    baselineAnalysis: {
      ranking: {
        rankedCandidates: actions.map((action, inputOrder) => ({
          candidateHandle: inputOrder === 0 ? 'slash-candidate' : 'fireball-candidate',
          inputOrder,
          executionKey: LiveHypothesis.candidateExecutionIdentity(action),
          status: 'ranked',
          worstCaseScore: inputOrder === 0 ? 7 : 10
        }))
      }
    }
  };
}

function project(fixture, actions, profileBinding = fixture.profileBinding) {
  const analysis = modeAnalysis(actions);
  return ModeRankings.projectStrategicMovesAcrossCurrentViewerModeHypothesisRankings(
    analysis,
    { legalActions: actions, actorId: fixture.bridge.actorId,
      currentViewerModeProfileBinding: profileBinding }
  );
}

// A source-bound nonempty allowed_modes list changes the named sensitivity
// profile while leaving the descriptor-ignored baseline intact.
{
  const fixture = createFixture('solo', {
    slash: { allowed_modes: ['solo'] },
    fireball: { allowed_modes: ['team'] }
  });
  assert.equal(fixture.profileBinding.mode, 'solo');
  const slash = createAction(fixture, 'Slash', 'game-client:enemy:1');
  const fireball = createAction(fixture, 'Fireball', 'game-client:enemy:1');
  const legalActions = Object.freeze([slash, fireball]);
  const result = project(fixture, legalActions);
  assert.equal(result.currentMode, 'solo');
  assert.equal(result.authority, 'observational_only_not_legality');
  assert.equal(result.probabilitiesAssigned, false);
  assert.equal(result.liveSubmissionAuthorized, false);
  assert.deepEqual(result.observationCoverage.unknownCandidateHandles, []);
  assert.equal(result.modeHypotheses[0].id, 'descriptor_ignored');
  assert.equal(result.modeHypotheses[0].candidateCount, 2);
  assert.equal(result.modeHypotheses[0].bestCandidateHandle, 'fireball-candidate');
  assert.equal(result.modeHypotheses[1].id, 'known_allowed_modes_exclude_other_mode');
  assert.equal(result.modeHypotheses[1].candidateCount, 1);
  assert.equal(result.modeHypotheses[1].bestCandidateHandle, 'slash-candidate');
  assert.deepEqual(result.modeHypotheses[1].blockedCandidateHandles, ['fireball-candidate']);
  assert.equal(legalActions.length, 2);
  assert.equal(legalActions[0], slash);
  assert.equal(legalActions[1], fireball);
}

// The 5v5 path is sourced from the complete same-response roster, not page
// flags or a caller-provided mode.
{
  const fixture = createFixture('team', {
    slash: { allowed_modes: ['solo'] },
    fireball: { allowed_modes: ['team'] }
  });
  assert.equal(fixture.profileBinding.mode, 'team');
  const slash = createAction(fixture, 'Slash', 'game-client:enemy:1');
  const fireball = createAction(fixture, 'Fireball', 'game-client:enemy:1');
  const result = project(fixture, [slash, fireball]);
  assert.equal(result.currentMode, 'team');
  assert.equal(result.modeHypotheses[1].candidateCount, 1);
  assert.equal(result.modeHypotheses[1].bestCandidateHandle, 'fireball-candidate');
  assert.deepEqual(result.modeHypotheses[1].blockedCandidateHandles, ['slash-candidate']);
}

// A nonstandard complete roster remains unclassified; it never falls back to
// isSoloBattle or the adapter's presentation context.
{
  const fixture = createFixture('unclassified', {
    slash: { allowed_modes: ['solo'] },
    fireball: { allowed_modes: ['team'] }
  });
  assert.equal(fixture.profileBinding.mode, null);
  const actions = [
    createAction(fixture, 'Slash', 'game-client:enemy:1'),
    createAction(fixture, 'Fireball', 'game-client:enemy:1')
  ];
  const result = project(fixture, actions);
  assert.equal(result.status, 'withheld_current_mode_unclassified');
  assert.equal(result.currentMode, null);
  assert.deepEqual(result.modeHypotheses, []);
}

// Empty, null and missing source lists stay unknown. Their incomplete evidence
// withholds only the allowed-mode interpretation; the descriptor-ignored
// candidate baseline remains independently inspectable.
for (const [label, fields, expectedCategory] of [
  ['empty', { allowed_modes: [] }, 'empty'],
  ['null', { allowed_modes: null }, 'null'],
  ['missing', {}, 'missing']
]) {
  const fixture = createFixture('solo', {
    slash: { allowed_modes: ['solo'] },
    fireball: fields
  });
  const slash = createAction(fixture, 'Slash', 'game-client:enemy:1');
  const fireball = createAction(fixture, 'Fireball', 'game-client:enemy:1');
  const observation = DescriptorMetadata.readBoundCurrentViewerSkillAllowedModes(
    fireball, fixture.profileBinding, fixture.bridge.actorId, 'Fireball'
  );
  assert.equal(observation.bindingStatus, 'bound', label + ' remains a bound source observation');
  assert.equal(observation.category, expectedCategory);
  const result = project(fixture, [slash, fireball]);
  assert.equal(result.modeHypotheses[0].status, 'unique_best_under_interpretation');
  assert.equal(result.modeHypotheses[0].candidateCount, 2);
  assert.equal(result.status, 'withheld_incomplete_allowed_modes_evidence');
  assert.equal(result.modeHypotheses[1].candidateCount, 1);
  assert.equal(result.modeHypotheses[1].bestCandidateHandle, null);
  assert.deepEqual(result.observationCoverage.unknownCandidateHandles, ['fireball-candidate']);
}

// Nonstandard labels stay unknown when they do not explicitly include the
// supported current mode. A supported-mode match remains usable even when an
// additional nonstandard label is present.
for (const testCase of [
  {
    label: 'nonstandard-only',
    modes: ['other'],
    expectedStatus: 'withheld_incomplete_allowed_modes_evidence',
    expectedCount: 1,
    expectedUnknown: ['fireball-candidate'],
    expectedBlocked: []
  },
  {
    label: 'mixed-other-and-mismatch',
    modes: ['team', 'other'],
    expectedStatus: 'withheld_incomplete_allowed_modes_evidence',
    expectedCount: 1,
    expectedUnknown: ['fireball-candidate'],
    expectedBlocked: []
  },
  {
    label: 'supported-match-with-other',
    modes: ['solo', 'other'],
    expectedStatus: 'complete',
    expectedCount: 2,
    expectedUnknown: [],
    expectedBlocked: []
  }
]) {
  const fixture = createFixture('solo', {
    slash: { allowed_modes: ['solo'] },
    fireball: { allowed_modes: testCase.modes }
  });
  const slash = createAction(fixture, 'Slash', 'game-client:enemy:1');
  const fireball = createAction(fixture, 'Fireball', 'game-client:enemy:1');
  const observation = DescriptorMetadata.readBoundCurrentViewerSkillAllowedModes(
    fireball, fixture.profileBinding, fixture.bridge.actorId, 'Fireball'
  );
  assert.equal(observation.bindingStatus, 'bound', testCase.label);
  assert.equal(observation.category, 'known', testCase.label);
  assert.equal(observation.includesOther, true, testCase.label);
  const result = project(fixture, [slash, fireball]);
  assert.equal(result.modeHypotheses[0].candidateCount, 2,
    testCase.label + ': descriptor-ignored baseline remains unchanged');
  assert.equal(result.status, testCase.expectedStatus, testCase.label);
  assert.equal(result.modeHypotheses[1].candidateCount, testCase.expectedCount, testCase.label);
  if (testCase.expectedStatus === 'complete') {
    assert.notEqual(result.modeHypotheses[1].status,
      'withheld_incomplete_allowed_modes_evidence',
      testCase.label + ': an explicit supported-mode match is not made unknown by an extra label');
  } else {
    assert.equal(result.modeHypotheses[1].status,
      'withheld_incomplete_allowed_modes_evidence',
      testCase.label + ': unknown labels must withhold only the mode interpretation');
  }
  assert.deepEqual(result.modeHypotheses[1].unknownCandidateHandles,
    testCase.expectedUnknown, testCase.label);
  assert.deepEqual(result.modeHypotheses[1].blockedCandidateHandles,
    testCase.expectedBlocked, testCase.label);
}

// Response identity, actor and skill mismatches fail closed.
{
  const first = createFixture('solo', {
    slash: { allowed_modes: ['solo'] },
    fireball: { allowed_modes: ['team'] }
  });
  const second = createFixture('solo', {
    slash: { allowed_modes: ['solo'] },
    fireball: { allowed_modes: ['team'] }
  });
  const action = createAction(first, 'Slash', 'game-client:enemy:1');
  assert.equal(DescriptorMetadata.readBoundCurrentViewerSkillAllowedModes(
    action, second.profileBinding, first.bridge.actorId, 'Slash'
  ).bindingStatus, 'stale');
  assert.equal(DescriptorMetadata.readBoundCurrentViewerSkillAllowedModes(
    action, first.profileBinding, 'different-actor', 'Slash'
  ).bindingStatus, 'stale');
  assert.equal(DescriptorMetadata.readBoundCurrentViewerSkillAllowedModes(
    action, first.profileBinding, first.bridge.actorId, 'different-skill'
  ).bindingStatus, 'skill_mismatch');
  const staleProjection = project(first, [action], second.profileBinding);
  assert.equal(staleProjection.status, 'withheld_incomplete_allowed_modes_evidence');
  assert.equal(staleProjection.modeHypotheses[0].candidateCount, 1,
    'stale mode evidence does not erase the descriptor-ignored baseline');
}

// Duplicate aliases and accessor-backed fields remain unknown/fail closed
// without invoking a page getter.
{
  const duplicate = createFixture('solo', {
    fireball: { allowed_modes: ['solo'], modes: ['team'] }
  });
  const duplicateAction = createAction(duplicate, 'Fireball', 'game-client:enemy:1');
  const duplicateObservation = DescriptorMetadata.readBoundCurrentViewerSkillAllowedModes(
    duplicateAction, duplicate.profileBinding, duplicate.bridge.actorId, 'Fireball'
  );
  assert.equal(duplicateObservation.bindingStatus, 'bound');
  assert.equal(duplicateObservation.category, 'multiple_aliases');

  let getterCalls = 0;
  const accessorPayload = battlePayload('solo', {
    slash: { allowed_modes: ['solo'] }
  });
  delete accessorPayload.me.skills[1].allowed_modes;
  Object.defineProperty(accessorPayload.me.skills[1], 'allowed_modes', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error('allowed_modes getter must not execute');
    }
  });
  assert.throws(() => gameClientState.normalizeGameClientBattleState(accessorPayload, {
    pageUserId: 'u-1', myBattleSide: 'ally'
  }), error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
  'snapshot normalization rejects accessor-backed allowed_modes without reading it');
  assert.equal(getterCalls, 0);
  assert.throws(() => DescriptorMetadata.normalizeDescriptorMetadata(
    accessorPayload.me.skills[1], 1
  ), error => error?.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
  'direct descriptor normalization also rejects the accessor without invoking it');
  assert.equal(getterCalls, 0);
}

// Invalid non-array source values are not coerced into a mode list.
{
  const malformedPayload = battlePayload('solo', {
    slash: { allowed_modes: ['solo'] },
    fireball: { allowed_modes: 'solo' }
  });
  assert.throws(() => gameClientState.normalizeGameClientBattleState(malformedPayload, {
    pageUserId: 'u-1', myBattleSide: 'ally'
  }), error => error?.code === 'R420_SKILL_DESCRIPTOR_MODES_INVALID',
  'snapshot normalization rejects non-array allowed_modes');
  assert.throws(() => DescriptorMetadata.normalizeDescriptorMetadata(
    malformedPayload.me.skills[1], 1
  ), error => error?.code === 'R420_SKILL_DESCRIPTOR_MODES_INVALID',
  'direct descriptor normalization rejects non-array allowed_modes');
}

process.stdout.write('current-viewer mode sensitivity R1387: PASS\n');
