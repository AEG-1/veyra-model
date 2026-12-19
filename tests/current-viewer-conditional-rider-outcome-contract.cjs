'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const R420 = require('../src/actions/current_viewer_skill_descriptor_metadata.js');
const CurrentViewerActionProvider = require('../src/actions/current_viewer_native_legal_action_provider.js');
const NativeActionCatalog = require('../src/actions/native_action_catalog.js');
const AvailabilityR385 = require('../src/actions/native_availability_evidence_adapter.js');
const ActionEnvelope = require('../src/actions/current_viewer_action_envelope_provider.js');
const ActionTransport = require('../runtime/adapters/game_client_action_transport.js');
const PolicyRuntime = require('../src/strategy/policy_runtime.js');
const LiveHypothesisDecision = require('../src/strategy/live_hypothesis_decision.js');
const TargetProviderR423 = require('../src/actions/current_viewer_target_provider.js');

// Public current-viewer composition must own both event-outcome evidence
// providers. Otherwise a caller could fabricate a complete target outcome
// or replace the resolver of an otherwise legal conditional rider candidate.
for (const field of ['targetProvider', 'actionEnvelopeProvider']) {
  let callbackCalls = 0;
  const injectedProvider = () => {
    callbackCalls += 1;
    return { status: 'resolved', evidence: 'caller-fabricated-rider-outcome' };
  };
  assert.throws(
    () => CurrentViewerActionProvider.createCurrentViewerNativeLegalActionProvider({
      [field]: injectedProvider
    }),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_OWNED'
      && Array.isArray(error.suppliedFields)
      && error.suppliedFields.includes(field),
    field + ' replacement must be rejected by the public current-viewer composition'
  );
  assert.equal(callbackCalls, 0,
    field + ' must not execute while the public factory rejects the attempted override');
}


function currentViewerFixture({
  skillName, className, role, resourceName, resource, resourceCost = 0, requiresFullResource = 0,
  skillCost, skillType = 'atk', targetType = 'enemy',
  outcomeTargetMetadata = null, mutatePayload = null, actionEnvelopeProviderOverride = null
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
        type: skillType,
        target: targetType,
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

  if (typeof mutatePayload === 'function') mutatePayload(payload);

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
  const baseTargetProvider = TargetProviderR423.createCurrentViewerR244TargetProviderR423({
    normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
    readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
    resolveCurrentViewerSkillDescriptorBinding: R420.resolveCurrentViewerSkillDescriptorBinding
  });
  const targetProvider = args => {
    const result = baseTargetProvider(args);
    if (outcomeTargetMetadata == null) return result;
    return {
      ...result,
      targets: result.targets.map(spec => ({
        ...spec,
        metadata: outcomeTargetMetadata
      }))
    };
  };
  // The browser-facing factory deliberately owns its source-bound target
  // provider and rejects caller replacement. This contract injects synthetic
  // event-time rider metadata only to exercise the outcome boundary, so it
  // uses the lower-level Native catalog seam while retaining the exact
  // current-viewer availability, R423 target, R447 envelope, R244 inventory
  // identity, strict decision echo and unresolved-availability policy.
  const legalProvider = NativeActionCatalog.createNativeLegalActionProvider({
    availabilityProvider: AvailabilityR385.createCurrentViewerAvailabilityEvidenceProviderR385(),
    targetProvider,
    actionEnvelopeProvider: actionEnvelopeProviderOverride || ActionEnvelope.createCurrentViewerActionEnvelopeProvider(),
    runtimeSkillInventoryProvider: gameClientState.createGameClientRuntimeSkillInventoryProvider(),
    runtimeSkillInventoryProviderId: CurrentViewerActionProvider.providerId,
    runtimeSkillInventoryProviderConfigHash: CurrentViewerActionProvider.providerConfigSha256,
    requireRuntimeSkillInventory: true,
    requireDecisionBindingEcho: true,
    unresolvedAvailabilityPolicy: 'exclude_skill'
  });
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
  // R244 creates a sourceFieldStates record for every current-viewer roster
  // unit, but the approved source projection does not include any Party AP
  // fields. makeCombatant() supplies zero/false/null simulator defaults for
  // the same fields. Those defaults must remain unknown on the live path:
  // otherwise R443 can incorrectly advertise a refresh of an already-active
  // or unobserved party buff as a safe current-viewer action.
  {
    const fixture = currentViewerFixture({
      skillName: 'Sanctified Breach',
      className: 'Cleric',
      role: 'Cleric',
      resourceName: 'Grace',
      resource: 0,
      skillCost: 3,
      skillType: 'support',
      targetType: 'party'
    });
    const recipients = fixture.bridge.roster.filter(unit => unit.side === 'ally');
    assert.equal(recipients.length, 5);
    assert.ok(recipients.every(unit => unit.sourceFieldStates
      && !Object.prototype.hasOwnProperty.call(unit.sourceFieldStates, 'partyArmorPenTurns')
      && !Object.prototype.hasOwnProperty.call(unit.sourceFieldStates, 'partyArmorPenBuff')
      && !Object.prototype.hasOwnProperty.call(unit.sourceFieldStates, 'partyArmorPenApplierId')
      && !Object.prototype.hasOwnProperty.call(unit.sourceFieldStates, 'partyArmorPenSkipNextOwnerEnd')),
    'the accepted R244 source adapter does not establish Party AP state');

    const actions = fixture.legalProvider(
      fixture.bridge.roster, fixture.bridge.actorId, fixture.providerContext
    );
    assert.equal(actions.length, 0,
      'a live Support candidate must not be emitted from simulator-default Party AP state');
    const disposition = actions._nativeDecisionMetadata.skillDispositionReport
      .find(item => item.skillName === 'Sanctified Breach');
    assert.ok(disposition);
    assert.equal(disposition.status, 'unresolved');
    assert.equal(disposition.reasonCode, 'action_envelope_input_unknown');
    assert.ok(disposition.envelopeRejections.some(row =>
      row.unresolvedInputs.includes('partyArmorPenRefreshOrStackingState')),
    'an unobserved Party AP tuple must quarantine Sanctified Breach alone');
    assert.equal(disposition.targetSetProbe, undefined,
      'the same-response R423 party target partition is complete and remains separate from the AP-state blocker');
  }

  // Native envelope identity checks use the shared resource-name alias
  // reader. Wrong names and conflicting camel/snake aliases remain unresolved
  // without falling back to whichever property the old consumer read first.
  {
    const wrongResource = currentViewerFixture({
      skillName: 'Sanctified Breach',
      className: 'Cleric',
      role: 'Cleric',
      resourceName: 'Rage',
      resource: 0,
      skillCost: 3,
      skillType: 'support',
      targetType: 'party'
    });
    const actions = wrongResource.legalProvider(
      wrongResource.bridge.roster, wrongResource.bridge.actorId, wrongResource.providerContext
    );
    const disposition = actions._nativeDecisionMetadata.skillDispositionReport
      .find(item => item.skillName === 'Sanctified Breach');
    assert.equal(disposition.status, 'unresolved');
    assert.ok(disposition.envelopeRejections.some(row =>
      row.unresolvedInputs.includes('R187AdvancedResourceName')),
    'Rage cannot satisfy the R187 Sanctified Breach Grace/Zeal resource identity');
  }
  {
    const conflictingResource = currentViewerFixture({
      skillName: 'Sanctified Breach',
      className: 'Cleric',
      role: 'Cleric',
      resourceName: 'Grace',
      resource: 0,
      skillCost: 3,
      skillType: 'support',
      targetType: 'party'
    });
    const actor = conflictingResource.bridge.roster.find(unit =>
      unit.id === conflictingResource.bridge.actorId);
    actor.advanced_resource_name = 'Zeal';
    const actions = conflictingResource.legalProvider(
      conflictingResource.bridge.roster,
      conflictingResource.bridge.actorId,
      conflictingResource.providerContext
    );
    const disposition = actions._nativeDecisionMetadata.skillDispositionReport
      .find(item => item.skillName === 'Sanctified Breach');
    assert.equal(disposition.status, 'unresolved');
    assert.ok(disposition.envelopeRejections.some(row =>
      row.unresolvedInputs.includes('R187AdvancedResourceName')),
    'conflicting Grace/Zeal aliases cannot be resolved by precedence');
  }

  // The current-viewer envelope must bind an R182 resource-pair decision to
  // the same numeric meter read. A descriptor callback that changes Focus to
  // Rage during that read cannot leave the cached Focus pair resolved.
  {
    const fixture = currentViewerFixture({
      skillName: 'Deadeye Release',
      className: 'Archer',
      role: 'Mage',
      resourceName: 'Focus',
      resource: 0,
      skillCost: 8
    });
    const actorIndex = fixture.bridge.roster.findIndex(unit =>
      unit.id === fixture.bridge.actorId);
    assert.ok(actorIndex >= 0);
    const backing = fixture.bridge.roster[actorIndex];
    let changedIdentity = false;
    fixture.bridge.roster[actorIndex] = new Proxy(backing, {
      getOwnPropertyDescriptor(target, key) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        if (key === 'resource' && !changedIdentity) {
          changedIdentity = true;
          Reflect.defineProperty(target, 'advancedResourceName', {
            ...Reflect.getOwnPropertyDescriptor(target, 'advancedResourceName'),
            value: 'Rage'
          });
        }
        return descriptor;
      }
    });
    const actions = fixture.legalProvider(
      fixture.bridge.roster, fixture.bridge.actorId, fixture.providerContext
    );
    const disposition = actions._nativeDecisionMetadata.skillDispositionReport
      .find(item => item.skillName === 'Deadeye Release');
    assert.equal(changedIdentity, true,
      'the resource meter descriptor trap must run during Native candidate qualification');
    assert.ok(disposition,
      'the captured current-viewer action remains represented in the disposition report');
    assert.notEqual(disposition.status, 'legal_candidates',
      'the envelope must not resolve a Focus action after its identity changes to Rage');
    assert.ok(disposition.status === 'unresolved' || disposition.status === 'excluded',
      'the mismatched snapshot is kept unresolved or excluded, never ranked as legal');
  }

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

  // The live transport must expand the Native-issued R445 Spellbreaker
  // outcome hypotheses before scoring its per-world candidates. Without this
  // bridge the lower-level scorer sees five unresolved actions in every world
  // and withholds the recommendation even though the maintained consumer
  // already knows how to materialize both unweighted outcomes.
  {
    const fixture = currentViewerFixture({
      skillName: 'Spellbreaker Cut',
      className: 'Magic Knight',
      role: 'Mage',
      resourceName: 'Runic Energy',
      resource: 0,
      skillCost: 8,
      mutatePayload(payload) {
        payload.last_log_id = 13;
        payload.new_logs = [{
          id: 13,
          details: { kind: 'future_event' },
          content: 'An unclassified event supplies the bounded baseline evidence.'
        }];
      }
    });
    const legalActions = fixture.legalProvider(
      fixture.bridge.roster, fixture.bridge.actorId, fixture.providerContext
    );
    assert.equal(legalActions.length, 5);
    assert.ok(legalActions.every(action => action.outcomeStatus === 'unresolved'));
    const preferredExecutionKey =
      LiveHypothesisDecision.candidateExecutionIdentity(legalActions[0]);
    const observedBonusStates = new Set();
    let scoredWorldCount = 0;
    let submitCalls = 0;
    const result = await ActionTransport.runGameClientEngineTurn({
      payload: fixture.payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 13,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload, pageUserId, myBattleSide }) =>
        gameClientState.buildGameClientNativeEngineInput({ payload, pageUserId, myBattleSide }),
      legalActionsProvider: (roster, actorId, context) =>
        fixture.legalProvider(roster, actorId, context),
      chooseMove: input => PolicyRuntime.chooseMechanicsMove({ ...input, luckSamples: 0 }),
      hypothesisChooseMove({ legalActions: worldActions }) {
        scoredWorldCount += 1;
        assert.equal(worldActions.length, 5);
        const rankedActions = worldActions.map(action => {
          const outcome = action.riderOutcomes?.spellbreakerCut;
          assert.ok(outcome,
            'each per-world Spellbreaker candidate must receive its own trusted R445 outcome');
          assert.equal(action.outcomeStatus, undefined,
            'the scenario-specific outcome must be resolved before the world scorer receives the candidate');
          assert.equal(typeof outcome.bonusApplied, 'boolean');
          assert.equal(action.hypothesisOutcome?.evidenceClass, 'simulator_assumption',
            'the scenario-derived rider outcome must retain its inferred evidence class');
          assert.equal(Object.hasOwn(action.hypothesisOutcome || {}, 'probability'), false,
            'enumerated outcome alternatives are not probabilities');
          observedBonusStates.add(outcome.bonusApplied);
          const executionKey = LiveHypothesisDecision.candidateExecutionIdentity(action);
          return {
            action,
            rankingEligible: true,
            decisionScore: (executionKey === preferredExecutionKey ? 100 : 90)
              + (outcome.bonusApplied ? 0.25 : 0)
          };
        });
        return { rankedActions };
      },
      hypothesisScoreBasis: 'test_r445_spellbreaker_world_outcome_projection',
      hypothesisAnalysisProvider: ({
        matchId, turnNo, actorId, currentRoster, sourceCursor, eventEvidence
      }) => {
        assert.deepEqual(eventEvidence.logRows.map(row => ({
          logId: row.logId, kind: row.kind, hasDetails: row.hasDetails
        })), [{ logId: 13, kind: 'future_event', hasDetails: true }],
        'the same-response R246 projection must retain the unrecognized details.kind as unknown context');
        return LiveHypothesisDecision.buildLiveHypothesisSet({
          matchId,
          turnNo,
          actorId,
          baselineState: currentRoster,
          sourceCursor,
          hypothesisGroups: [],
          unmodeledMechanics: [{
            mechanic: 'unrecognized_response_event',
            targetScope: 'global',
            recipientId: null,
            disposition: 'unrecognized_event_kind',
            rationale: 'The event is retained as unknown context and does not establish any mechanic.',
            eventLogIds: [13],
            evidenceRefs: ['live-response:7001:log:13']
          }]
        });
      },
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('the production-submission lock must prevent this synthetic transport');
        }
      }
    });

    assert.equal(result.status, 'shadow_only');
    assert.equal(result.decision.selectionStatus, 'selected_hypothesis_world_union_candidate');
    assert.ok(result.decision.chosenAction);
    assert.equal(result.decision.chosenAction.skill.name, 'Spellbreaker Cut');
    assert.equal(result.decision.chosenAction.outcomeStatus, 'unresolved',
      'selection preserves the source candidate unknownness; it is not relabelled as corroborated');
    const ranking = result.decision.liveHypothesisAnalysis;
    assert.equal(ranking.worldCount, 32,
      'five independently expanded target outcomes produce the complete 2^5 scenario set');
    assert.equal(ranking.hypothesisSet.probabilitiesAssigned, false);
    assert.ok(ranking.hypothesisSet.evidenceRefs.includes('live-response:7001:log:13'),
      'the unrecognized response event stays bound to the exact hypothesis set');
    assert.equal(ranking.providerOutcomeExpansion.status, 'no_unexpanded_provider_spellbreaker_candidates');
    assert.equal(ranking.providerOutcomeExpansion.unsupportedCandidateCount, 0);
    assert.equal(ranking.candidateSetCoverage.complete, true);
    assert.equal(ranking.rankedCandidates.length, 5);
    assert.ok(ranking.rankedCandidates.every(row => row.status === 'ranked'
      && row.availability.presentWorldCount === 32),
    'all five exact Native candidates must remain scoreable across every outcome world');
    assert.equal(scoredWorldCount, 32);
    assert.deepEqual([...observedBonusStates].sort(), [false, true],
      'the live scorer must see both unweighted outcome alternatives');
    assert.equal(result.submission.requestSent, false);
    assert.equal(submitCalls, 0);
    assert.equal(result.decision.liveHypothesisAnalysisStatus.candidateOutcomeExpansion.status, 'expanded');
    assert.equal(result.decision.liveHypothesisAnalysisStatus.candidateOutcomeExpansion.addedGroupCount, 5);
    assert.equal(result.decision.liveHypothesisAnalysisStatus.candidateOutcomeExpansion.candidateCount, 5);
  }

  // The builder-issued set above is the positive control: its private
  // capability reaches R445 expansion and the bounded 32-world scorer. A
  // provider-forged Proxy must be rejected by the same issuer check before
  // even reading its scenarios accessor or dispatching a Proxy [[Get]] trap.
  {
    const fixture = currentViewerFixture({
      skillName: 'Spellbreaker Cut',
      className: 'Magic Knight',
      role: 'Mage',
      resourceName: 'Runic Energy',
      resource: 0,
      skillCost: 8,
      mutatePayload(payload) {
        payload.last_log_id = 13;
        payload.new_logs = [{
          id: 13,
          details: { kind: 'future_event' },
          content: 'An unclassified event supplies the bounded baseline evidence.'
        }];
      }
    });
    let scenarioGetterCalls = 0;
    let scenarioProxyGetCalls = 0;
    let worldScoreCalls = 0;
    let submitCalls = 0;
    const untrustedTarget = {};
    Object.defineProperty(untrustedTarget, 'scenarios', {
      enumerable: true,
      configurable: true,
      get() {
        scenarioGetterCalls += 1;
        return [];
      }
    });
    const untrustedHypothesisSet = new Proxy(untrustedTarget, {
      get(target, key, receiver) {
        if (key === 'scenarios') scenarioProxyGetCalls += 1;
        return Reflect.get(target, key, receiver);
      }
    });
    const result = await ActionTransport.runGameClientEngineTurn({
      payload: fixture.payload,
      pageUserId: 'u-1',
      myBattleSide: 'ally',
      matchId: 7001,
      lastLogId: 13,
      sinceLogId: 12,
      expectedTurnNo: 4,
      engineInputProvider: ({ payload, pageUserId, myBattleSide }) =>
        gameClientState.buildGameClientNativeEngineInput({ payload, pageUserId, myBattleSide }),
      legalActionsProvider: (roster, actorId, context) =>
        fixture.legalProvider(roster, actorId, context),
      chooseMove: input => PolicyRuntime.chooseMechanicsMove({ ...input, luckSamples: 0 }),
      hypothesisChooseMove({ legalActions: worldActions }) {
        worldScoreCalls += 1;
        return { rankedActions: worldActions.map(action => ({
          action, rankingEligible: true, decisionScore: 1
        })) };
      },
      hypothesisAnalysisProvider: () => untrustedHypothesisSet,
      transport: {
        async submit() {
          submitCalls += 1;
          throw new Error('an untrusted hypothesis set must never reach submit()');
        }
      }
    });

    assert.equal(result.status, 'shadow_only');
    assert.equal(result.decision.liveHypothesisAnalysisStatus.status, 'unavailable');
    assert.equal(result.decision.liveHypothesisAnalysisStatus.code, 'LIVE_HYPOTHESIS_SET_UNTRUSTED',
      'the builder-issued capability check rejects a provider-forged set');
    assert.equal(scenarioGetterCalls, 0,
      'the transport must not invoke an accessor on an untrusted hypothesis set');
    assert.equal(scenarioProxyGetCalls, 0,
      'the transport must not read scenarios through the Proxy before issuer validation');
    assert.equal(worldScoreCalls, 0,
      'no world scorer runs after the private capability rejects the provider result');
    assert.equal(result.submission.requestSent, false);
    assert.equal(submitCalls, 0,
      'the untrusted provider result never reaches the transport');
  }

  // Positive-shaped event payloads must still satisfy the exact Engine
  // recipient contract before the Native envelope may call them complete.
  // Malformed rows stay outcome-unresolved while all five legal target
  // candidates remain visible; they never reach policy ranking or transport.
  const assertOutcomeRemainsUnresolved = ({ skillName, outcomeTargetMetadata, mutatePayload, reasonCode }) => {
    const row = skillName === 'Blessed Recovery'
      ? { skillName, className: 'Saint', role: 'Cleric', resourceName: 'Grace', resource: 0, skillCost: 8 }
      : { skillName: 'Heaven Mercy', className: 'Saint', role: 'Cleric', resourceName: 'Grace', resource: 100,
          resourceCost: 0, requiresFullResource: 1, skillCost: 15 };
    const fixture = currentViewerFixture({ ...row, outcomeTargetMetadata, mutatePayload });
    const actions = fixture.legalProvider(fixture.bridge.roster, fixture.bridge.actorId, fixture.providerContext);
    assert.equal(actions.length, 5, skillName + ': invalid event-time heal recipients must not erase legal target candidates');
    assert.equal(actions.every(action => action.outcomeStatus === 'unresolved'), true,
      skillName + ': invalid event-time recipient rows remain outcome-unresolved');
    assert.equal(actions.every(action => action.outcomeReasonCode === reasonCode), true);
    assert.equal(actions.every(action => action.riderOutcomes == null), true,
      skillName + ': malformed recipient information must not reach the Engine as a resolved rider outcome');
    const disposition = actions._nativeDecisionMetadata.skillDispositionReport
      .find(item => item.skillName === skillName);
    assert.equal(disposition.status, 'legal_candidates_outcome_unresolved');
    assert.equal(disposition.legalActionCount, 5);
    assert.equal(disposition.outcomeStatus, 'unresolved');
  };

  const blessedEvidence = 'synthetic test evidence: recipient row is intentionally invalid';
  const blessedBase = { cleanse: null, evidence: blessedEvidence };
  assertOutcomeRemainsUnresolved({
    skillName: 'Blessed Recovery',
    reasonCode: 'blessed_recovery_outcome_unresolved',
    outcomeTargetMetadata: { blessedRecovery: {
      ...blessedBase, recipientHeals: [{ recipientId: 'game-client:enemy:1', appliedAmount: 10 }]
    } }
  });
  assertOutcomeRemainsUnresolved({
    skillName: 'Blessed Recovery',
    reasonCode: 'blessed_recovery_outcome_unresolved',
    outcomeTargetMetadata: { blessedRecovery: {
      ...blessedBase, recipientHeals: [
        { recipientId: 'game-client:ally:2', appliedAmount: 10 },
        { recipientId: 'game-client:ally:2', appliedAmount: 12 }
      ]
    } }
  });
  assertOutcomeRemainsUnresolved({
    skillName: 'Blessed Recovery',
    reasonCode: 'blessed_recovery_outcome_unresolved',
    outcomeTargetMetadata: { blessedRecovery: {
      ...blessedBase,
      cleanse: { effectName: 'Poison', recipientId: 'game-client:enemy:1' },
      recipientHeals: []
    } }
  });
  assertOutcomeRemainsUnresolved({
    skillName: 'Blessed Recovery',
    reasonCode: 'blessed_recovery_outcome_unresolved',
    outcomeTargetMetadata: { blessedRecovery: {
      ...blessedBase, recipientHeals: [{ recipientId: 'game-client:ally:2', appliedAmount: '10' }]
    } }
  });
  assertOutcomeRemainsUnresolved({
    skillName: 'Blessed Recovery',
    reasonCode: 'blessed_recovery_outcome_unresolved',
    outcomeTargetMetadata: { blessedRecovery: {
      cleanse: { effectName: 'Frostfire', recipientId: 'game-client:ally:1' },
      evidence: blessedEvidence,
      recipientHeals: []
    } }
  });
  assertOutcomeRemainsUnresolved({
    skillName: 'Blessed Recovery',
    reasonCode: 'blessed_recovery_outcome_unresolved',
    mutatePayload(payload) {
      payload.teams.ally.players_by_num['2'].alive = false;
      payload.teams.ally.players_by_num['2'].hp = 0;
    },
    outcomeTargetMetadata: { blessedRecovery: {
      ...blessedBase, recipientHeals: [{ recipientId: 'game-client:ally:2', appliedAmount: 10 }]
    } }
  });

  assertOutcomeRemainsUnresolved({
    skillName: 'Heaven Mercy',
    reasonCode: 'heaven_mercy_outcome_unresolved',
    outcomeTargetMetadata: { heavenMercy: {
      casterHealApplied: 10,
      recipientHeals: [{ recipientId: 'game-client:enemy:1', appliedAmount: 10 }]
    } }
  });
  assertOutcomeRemainsUnresolved({
    skillName: 'Heaven Mercy',
    reasonCode: 'heaven_mercy_outcome_unresolved',
    outcomeTargetMetadata: { heavenMercy: {
      casterHealApplied: 10,
      recipientHeals: [
        { recipientId: 'game-client:ally:2', appliedAmount: 10 },
        { recipientId: 'game-client:ally:2', appliedAmount: 12 }
      ]
    } }
  });
  assertOutcomeRemainsUnresolved({
    skillName: 'Heaven Mercy',
    reasonCode: 'heaven_mercy_outcome_unresolved',
    outcomeTargetMetadata: { heavenMercy: {
      casterHealApplied: 10,
      recipientHeals: [{ recipientId: 'game-client:ally:2', appliedAmount: '10' }]
    } }
  });
  assertOutcomeRemainsUnresolved({
    skillName: 'Heaven Mercy',
    reasonCode: 'heaven_mercy_outcome_unresolved',
    mutatePayload(payload) {
      payload.teams.ally.players_by_num['2'].alive = false;
      payload.teams.ally.players_by_num['2'].hp = 0;
    },
    outcomeTargetMetadata: { heavenMercy: {
      casterHealApplied: 10,
      recipientHeals: [{ recipientId: 'game-client:ally:2', appliedAmount: 10 }]
    } }
  });

  // A fully well-formed team record remains accepted; the new validation
  // narrows malformed outcome handling rather than disabling conditional rows.
  {
    const fixture = currentViewerFixture({
      skillName: 'Blessed Recovery', className: 'Saint', role: 'Cleric',
      resourceName: 'Grace', resource: 0, skillCost: 8,
      outcomeTargetMetadata: { blessedRecovery: {
        cleanse: null,
        evidence: 'synthetic positive control: fully typed same-side recipient',
        recipientHeals: [{ recipientId: 'game-client:ally:2', appliedAmount: 10 }]
      } }
    });
    const actions = fixture.legalProvider(fixture.bridge.roster, fixture.bridge.actorId, fixture.providerContext);
    assert.equal(actions.length, 5);
    assert.equal(actions.every(action => action.outcomeStatus == null), true);
    const expectedOutcome = {
      cleanse: null,
      evidence: 'synthetic positive control: fully typed same-side recipient',
      recipientHeals: [{ recipientId: 'game-client:ally:2', appliedAmount: 10 }]
    };
    assert.deepEqual(actions.map(action => action.riderOutcomes?.blessedRecovery),
      Array.from({ length: 5 }, () => structuredClone(expectedOutcome)),
      'the complete event-time Blessed Recovery outcome must be preserved for every legal target');
  }
  {
    const fixture = currentViewerFixture({
      skillName: 'Heaven Mercy', className: 'Saint', role: 'Cleric',
      resourceName: 'Grace', resource: 100, resourceCost: 0, requiresFullResource: 1, skillCost: 15,
      outcomeTargetMetadata: { heavenMercy: {
        casterHealApplied: 10,
        recipientHeals: [{ recipientId: 'game-client:ally:1', appliedAmount: 10 }, { recipientId: 'game-client:ally:2', appliedAmount: 8 }]
      } }
    });
    const actions = fixture.legalProvider(fixture.bridge.roster, fixture.bridge.actorId, fixture.providerContext);
    assert.equal(actions.length, 5);
    assert.equal(actions.every(action => action.outcomeStatus == null), true);
    const expectedOutcome = {
      casterHealApplied: 10,
      recipientHeals: [
        { recipientId: 'game-client:ally:1', appliedAmount: 10 },
        { recipientId: 'game-client:ally:2', appliedAmount: 8 }
      ]
    };
    assert.deepEqual(actions.map(action => action.riderOutcomes?.heavenMercy),
      Array.from({ length: 5 }, () => structuredClone(expectedOutcome)),
      'the complete event-time Heaven Mercy outcome must be preserved for every legal target');
  }



  // A hypothesis-only partial envelope is still outcome metadata. It must not
  // be silently ignored and turned into an apparently resolved legal action.
  {
    const baseEnvelopeProvider = ActionEnvelope.createCurrentViewerActionEnvelopeProvider();
    const partialHypothesisProvider = args => {
      const envelope = baseEnvelopeProvider(args);
      if (args.skill?.name !== 'Blessed Recovery') return envelope;
      const partial = { ...envelope };
      delete partial.outcomeStatus;
      delete partial.outcomeReasonCode;
      delete partial.outcomeUnresolvedInputs;
      delete partial.outcomeEvidence;
      return partial;
    };
    const row = cases.find(item => item.skillName === 'Blessed Recovery');
    const fixture = currentViewerFixture({
      ...row,
      actionEnvelopeProviderOverride: partialHypothesisProvider
    });
    assert.throws(
      () => fixture.legalProvider(fixture.bridge.roster, fixture.bridge.actorId, fixture.providerContext),
      error => error && error.code === 'STRATEGY_ACTION_OUTCOME_UNRESOLVED_SCHEMA_INVALID',
      'hypothesis-only envelope metadata must fail closed instead of being silently discarded'
    );
  }

  // Prove the Native target-provider snapshot rejects nested unsafe metadata.
  function assertMetadataSnapshotRejected(row, metadata, label) {
    const fixture = currentViewerFixture({ ...row, outcomeTargetMetadata: metadata });
    assert.throws(() => fixture.legalProvider(fixture.bridge.roster, fixture.bridge.actorId, fixture.providerContext),
      error => error && error.code === 'STRATEGY_TARGET_METADATA_INVALID', label);
  }
  {
    let getterCalls=0;
    const outcome={cleanse:null,evidence:'synthetic descriptor-boundary fixture',recipientHeals:[]};
    Object.defineProperty(outcome,'recipientHeals',{enumerable:true,configurable:true,get(){getterCalls++;return[];}});
    assertMetadataSnapshotRejected(cases.find(row=>row.skillName==='Blessed Recovery'),{blessedRecovery:outcome},
      'Blessed Recovery nested accessor must fail closed');
    assert.equal(getterCalls,0);
  }
  {
    // JavaScript cannot identify a Proxy without invoking reflection. These
    // traps are counted separately from ordinary [[Get]] and bounded by the
    // Native own-data snapshot's node/property budgets.
    let getCalls=0,prototypeCalls=0,ownKeysCalls=0,descriptorCalls=0;
    const outcome=new Proxy({cleanse:null,evidence:'synthetic descriptor-boundary fixture',recipientHeals:[]},{
      get(target,key,receiver){getCalls++;return Reflect.get(target,key,receiver);},
      getPrototypeOf(target){prototypeCalls++;return Reflect.getPrototypeOf(target);},
      ownKeys(target){ownKeysCalls++;return Reflect.ownKeys(target);},
      getOwnPropertyDescriptor(target,key){descriptorCalls++;if(key==='recipientHeals')throw new Error('descriptor trap');return Reflect.getOwnPropertyDescriptor(target,key);}
    });
    assertMetadataSnapshotRejected(cases.find(row=>row.skillName==='Blessed Recovery'),{blessedRecovery:outcome},
      'Blessed Recovery nested Proxy must fail closed');
    assert.equal(getCalls,0,'ordinary Proxy [[Get]] must not execute');
    assert.equal(prototypeCalls,1,'one prototype reflection is used for this Proxy node');
    assert.equal(ownKeysCalls,1,'one own-key reflection is used for this Proxy node');
    assert.equal(descriptorCalls,3,'only the three reported own descriptors are inspected');
  }
  {
    let getterCalls=0;const recipient={recipientId:'game-client:ally:2'};
    Object.defineProperty(recipient,'appliedAmount',{enumerable:true,configurable:true,get(){getterCalls++;return 10;}});
    assertMetadataSnapshotRejected(cases.find(row=>row.skillName==='Heaven Mercy'),
      {heavenMercy:{casterHealApplied:10,recipientHeals:[recipient]}},
      'Heaven Mercy nested recipient accessor must fail closed');
    assert.equal(getterCalls,0);
  }
  {
    // Reflection traps are permitted only within the same bounded walk; no
    // ordinary property Get is performed on this adversarial object.
    let getCalls=0,prototypeCalls=0,ownKeysCalls=0,descriptorCalls=0;
    const outcome=new Proxy({casterHealApplied:10,recipientHeals:[{recipientId:'game-client:ally:2',appliedAmount:10}]},{
      get(target,key,receiver){getCalls++;return Reflect.get(target,key,receiver);},
      getPrototypeOf(target){prototypeCalls++;return Reflect.getPrototypeOf(target);},
      ownKeys(target){ownKeysCalls++;return Reflect.ownKeys(target);},
      getOwnPropertyDescriptor(target,key){descriptorCalls++;if(key==='recipientHeals')throw new Error('descriptor trap');return Reflect.getOwnPropertyDescriptor(target,key);}
    });
    assertMetadataSnapshotRejected(cases.find(row=>row.skillName==='Heaven Mercy'),{heavenMercy:outcome},
      'Heaven Mercy nested Proxy must fail closed');
    assert.equal(getCalls,0,'ordinary Proxy [[Get]] must not execute');
    assert.equal(prototypeCalls,1);
    assert.equal(ownKeysCalls,1);
    assert.equal(descriptorCalls,2,'only the two reported own descriptors are inspected');
  }
  console.log('R445 conditional rider outcome contract passed: Spellbreaker Cut, Blessed Recovery and Heaven Mercy retain all independently legal targets but never rank or submit with missing event-time outcome evidence.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
