'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const path = require('node:path');
const repositoryRoot = path.resolve(__dirname, '..');
global.__require = id => require(path.join(repositoryRoot, id));
global.__nativeRequire = require;
global.nativeRequire = require;

const LiveHypothesis = require('../src/strategy/live_hypothesis_decision.js');
const DecisionKernel = require('../src/entry/player_decision_kernel.js');
const ConsumerModule = require('../src/strategy/strategic_hypothesis_policy_consumer.js');
const Consumer = DecisionKernel.strategicHypothesisPolicy;
const ReadinessRankings = require('../src/strategy/current_viewer_readiness_rankings.js');
assert.equal(Consumer.READINESS_RESULT_SCHEMA, ConsumerModule.READINESS_RESULT_SCHEMA);
assert.equal(Consumer.scoreStrategicMovesAcrossReadinessHypotheses,
  ConsumerModule.scoreStrategicMovesAcrossReadinessHypotheses);
assert.equal(Consumer.READINESS_RANKINGS_RESULT_SCHEMA, ReadinessRankings.RESULT_SCHEMA);
assert.equal(Consumer.scoreStrategicMovesAcrossReadinessHypothesisRankings,
  ReadinessRankings.scoreStrategicMovesAcrossReadinessHypothesisRankings);
assert.equal(typeof ConsumerModule.projectStrategicMovesAcrossReadinessHypothesesFromBaselineAnalysis, 'function');
assert.equal(typeof ReadinessRankings.projectStrategicMovesAcrossReadinessHypothesisRankings, 'function');
assert.equal(Consumer.READINESS_SELECTION_RESULT_SCHEMA,
  ConsumerModule.READINESS_SELECTION_RESULT_SCHEMA);
assert.equal(Consumer.selectRobustCandidateAcrossReadinessHypotheses,
  ConsumerModule.selectRobustCandidateAcrossReadinessHypotheses,
  'the browser DecisionKernel exposes the maintained robust readiness selector');

const baselineState = [
  {
    id: 'actor', side: 'ally', position: 1,
    hp: 40, maxHP: 100, alive: true, shield: 0, tokens: 10, tokensMax: 100, poisonTurns: 0,
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  },
  {
    id: 'recipient', side: 'ally', position: 2,
    hp: 70, maxHP: 100, alive: true, shield: 0, poisonTurns: 0,
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  },
  {
    id: 'enemy', side: 'enemy', position: 1,
    hp: 80, maxHP: 100, alive: true, shield: 0,
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  }
];
const hypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
  matchId: 82501,
  turnNo: 4,
  actorId: 'actor',
  baselineState,
  sourceCursor: {
    sinceLogId: 40,
    lastLogId: 41,
    status: 'contiguous_response_batch_only'
  },
  hypothesisGroups: [{
    id: 'enemy-poison-clock',
    rationale: 'The current response cursor does not expose the enemy poison duration.',
    evidenceRefs: ['live-response:82501:log:41'],
    options: [
      {
        id: 'no-poison',
        assumption: 'No poison duration remains.',
        evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 0 }]
      },
      {
        id: 'one-turn',
        assumption: 'One poison turn remains.',
        evidenceClass: 'cross_source_inference',
        patches: [{ unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 1 }]
      },
      {
        id: 'three-turns',
        assumption: 'Three poison turns remain.',
        evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 3 }]
      }
    ]
  }]
});
assert.equal(hypothesisSet.coverage.truncated, false);

const bindingSchema = 'veyra.current_viewer_skill_descriptor_binding.r420.v1';
const metadataSchema = 'veyra.current_viewer_skill_descriptor_metadata.r422.v2';
const descriptorSource = 'same-response pvp_battle_state.php me.skills; viewer-private current actor only';
const identity = {
  matchId: '82501',
  lastLogId: 41,
  turnNo: 4,
  actorBattleKey: 'ally:1',
  viewerUserId: 'viewer-1',
  viewerSide: 'ally',
  pageUserId: 'viewer-1',
  pageUserIdType: 'string'
};

function descriptorAction(readiness, { staleMatch = false, accessorCooldown = false } = {}) {
  const descriptorIdentity = {
    ...identity,
    ...(staleMatch ? { matchId: '82502' } : {})
  };
  const descriptorMetadata = {
    schema: metadataSchema,
    descriptorSchema: 'rich_base',
    cooldownRemaining: readiness.cooldownRemaining,
    chargesRemaining: readiness.chargesRemaining,
    available: readiness.available,
    readinessSourceStates: {
      cooldownRemaining: readiness.cooldownSourceState,
      chargesRemaining: readiness.chargesSourceState,
      available: readiness.availableSourceState
    },
    sourceFieldsPresent: [
      'available', 'charges_remaining', 'cooldown_remaining', 'cost', 'id', 'name'
    ],
    rawDescriptor: {
      id: 'heal-1',
      name: 'Heal',
      cost: 5,
      cooldown_remaining: readiness.cooldownRemaining,
      charges_remaining: readiness.chargesRemaining,
      available: readiness.available
    }
  };
  if (accessorCooldown) {
    delete descriptorMetadata.cooldownRemaining;
    Object.defineProperty(descriptorMetadata, 'cooldownRemaining', {
      enumerable: true,
      configurable: true,
      get() {
        throw new Error('current-viewer readiness metadata getter must not run');
      }
    });
  }
  const decisionStateSha256 = 'a'.repeat(64);
  const providerConfigSha256 = 'b'.repeat(64);
  return {
    actionId: 'readiness-heal-self',
    actorId: 'actor',
    skill: { name: 'Heal', kind: 'heal', cost: 5 },
    targetId: 'actor',
    kind: 'heal',
    currentViewerSkillDescriptor: {
      schema: bindingSchema,
      source: descriptorSource,
      identity: descriptorIdentity,
      descriptor: {
        id: 'heal-1',
        name: 'Heal',
        tokenCost: null,
        descriptorMetadata
      }
    },
    tokenTransition: {
      before: 10,
      cost: 5,
      afterCost: 5,
      gain: 0,
      max: 100,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    },
    legalityEvidence: {
      runtimeDecisionBinding: {
        providerId: 'veyra-r244-current-viewer-me-skills-v1',
        decisionKey: 'current-viewer:decision:1:actor:' + decisionStateSha256.slice(0, 24),
        decisionStateSha256,
        invocation: 1,
        providerConfigSha256
      },
      currentViewerSkillDescriptor: {
        source: descriptorSource,
        identity: descriptorIdentity,
        descriptorSchema: 'rich_base',
        sourceFieldsPresent: descriptorMetadata.sourceFieldsPresent.slice()
      },
      tokenCost: {
        source: 'data/skill_book.json',
        authority: 'canonical_fixed_game_rule',
        readiness: {
          status: 'satisfied',
          currentTokens: 10,
          requiredTokens: 5,
          remainingAfterCost: 5,
          evidence: [
            'data/skill_book.json',
            'data/skill_cost_reference_2026-11-06.json'
          ]
        }
      }
    }
  };
}

const policyOptions = {
  actionResolvers: {
    Heal({ state, action }) {
      const binding = action.currentViewerSkillDescriptor;
      assert.ok(binding, 'StrategicPolicy scoring must preserve the validated current-viewer descriptor binding');
      assert.equal(
        binding.descriptor.descriptorMetadata.rawDescriptor.cost, 5,
        'the scorer clone must retain the exact raw same-response skill cost'
      );
      const afterState = structuredClone(state);
      const target = afterState.find(unit => String(unit.id) === String(action.targetId));
      assert.ok(target);
      target.hp = Math.min(target.maxHP, target.hp + 20);
      target.alive = target.hp > 0;
      return { afterState };
    }
  }
};

const positiveCooldown = descriptorAction({
  cooldownRemaining: 2,
  cooldownSourceState: 'number_positive',
  chargesRemaining: 2,
  chargesSourceState: 'number_positive',
  available: true,
  availableSourceState: 'boolean_true'
});
const cooldownResult = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
  hypothesisSet,
  actorId: 'actor',
  legalActions: [positiveCooldown],
  candidateSetProvider: () => ({ legalActions: [positiveCooldown], complete: true }),
  policyOptions
});
assert.equal(cooldownResult.schema, Consumer.READINESS_RESULT_SCHEMA);
assert.equal(cooldownResult.source, descriptorSource);
assert.equal(cooldownResult.authority, 'observational_only_not_legality');
assert.equal(cooldownResult.provenanceAuthenticatedByAdapter, false,
  'the existing candidate-provider trust boundary remains explicit in readiness output');
assert.equal(cooldownResult.interpretation, 'counterfactual_candidate_suppression_only');
assert.equal(cooldownResult.observationCoverage.complete, true, JSON.stringify(cooldownResult.observationCoverage));
assert.deepEqual(cooldownResult.readinessHypotheses.map(row => row.id), [
  'descriptor_ignored',
  'positive_cooldown_blocks',
  'zero_charges_blocks',
  'explicit_unavailable_blocks',
  'any_observed_block'
]);
assert.equal(cooldownResult.readinessHypotheses[0].status, 'unique_best_under_interpretation');
assert.equal(cooldownResult.readinessHypotheses[1].status, 'withheld_all_candidates_blocked',
  'an explicit positive cooldown is a block only in its named counterfactual interpretation');
assert.equal(cooldownResult.readinessHypotheses[2].status, 'unique_best_under_interpretation',
  'positive remaining charges do not become an inferred block');
assert.equal(cooldownResult.readinessHypotheses[3].status, 'unique_best_under_interpretation',
  'available=true never fabricates an availability bonus or authority');
assert.equal(cooldownResult.readinessHypotheses[4].status, 'withheld_all_candidates_blocked');
assert.equal(cooldownResult.recommendation.status, 'withheld_readiness_interpretation_sensitivity');
assert.equal(cooldownResult.recommendation.candidateHandle, null);
assert.equal(cooldownResult.probabilitiesAssigned, false);
assert.equal(cooldownResult.liveSubmissionAuthorized, false);
assert.equal(cooldownResult.baselineAnalysis.probabilitiesAssigned, false);
assert.equal(cooldownResult.baselineAnalysis.liveSubmissionAuthorized, false);

const availableDescriptor = descriptorAction({
  cooldownRemaining: 0,
  cooldownSourceState: 'number_zero',
  chargesRemaining: 1,
  chargesSourceState: 'number_positive',
  available: true,
  availableSourceState: 'boolean_true'
});
const stableResult = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
  hypothesisSet,
  actorId: 'actor',
  legalActions: [availableDescriptor],
  candidateSetProvider: () => ({ legalActions: [availableDescriptor], complete: true }),
  policyOptions
});
assert.equal(stableResult.observationCoverage.complete, true);
assert.equal(stableResult.recommendation.status, 'stable_across_enumerated_readiness_interpretations');
assert.equal(typeof stableResult.recommendation.candidateHandle, 'string');
assert.ok(stableResult.readinessHypotheses.every(row =>
  row.status === 'unique_best_under_interpretation'
    && row.candidateHandle === stableResult.recommendation.candidateHandle));

const zeroCharges = descriptorAction({
  cooldownRemaining: 0,
  cooldownSourceState: 'number_zero',
  chargesRemaining: 0,
  chargesSourceState: 'number_zero',
  available: true,
  availableSourceState: 'boolean_true'
});
const chargeResult = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
  hypothesisSet,
  actorId: 'actor',
  legalActions: [zeroCharges],
  candidateSetProvider: () => ({ legalActions: [zeroCharges], complete: true }),
  policyOptions
});
assert.equal(chargeResult.readinessHypotheses.find(row => row.id === 'zero_charges_blocks').status,
  'withheld_all_candidates_blocked');

const unavailable = descriptorAction({
  cooldownRemaining: 0,
  cooldownSourceState: 'number_zero',
  chargesRemaining: 2,
  chargesSourceState: 'number_positive',
  available: false,
  availableSourceState: 'boolean_false'
});
const unavailableResult = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
  hypothesisSet,
  actorId: 'actor',
  legalActions: [unavailable],
  candidateSetProvider: () => ({ legalActions: [unavailable], complete: true }),
  policyOptions
});
assert.equal(unavailableResult.readinessHypotheses.find(row =>
  row.id === 'explicit_unavailable_blocks').status, 'withheld_all_candidates_blocked');

// Boolean availability is known only when the wire-state label agrees with
// the own-data value. Both contradiction directions must remain unknown.
for (const [label, value, sourceState] of [
  ['false_labeled_true', false, 'boolean_true'],
  ['true_labeled_false', true, 'boolean_false']
]) {
  const contradictoryAvailability = descriptorAction({
    cooldownRemaining: 0,
    cooldownSourceState: 'number_zero',
    chargesRemaining: 2,
    chargesSourceState: 'number_positive',
    available: value,
    availableSourceState: sourceState
  });
  const contradictoryResult = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
    hypothesisSet,
    actorId: 'actor',
    legalActions: [contradictoryAvailability],
    candidateSetProvider: () => ({
      legalActions: [contradictoryAvailability],
      complete: true
    }),
    policyOptions
  });
  assert.equal(contradictoryResult.observationCoverage.complete, false, label);
  assert.equal(contradictoryResult.recommendation.status,
    'withheld_incomplete_readiness_evidence', label);
  const explicitUnavailableProfile = contradictoryResult.readinessHypotheses.find(row =>
    row.id === 'explicit_unavailable_blocks');
  assert.equal(explicitUnavailableProfile.status,
    'withheld_incomplete_readiness_evidence', label);
  assert.deepEqual(explicitUnavailableProfile.blockedCandidateHandles, [], label);
  assert.equal(explicitUnavailableProfile.unknownCandidateHandles.length, 1, label);
  const anyObservedBlockProfile = contradictoryResult.readinessHypotheses.find(row =>
    row.id === 'any_observed_block');
  assert.equal(anyObservedBlockProfile.status,
    'withheld_incomplete_readiness_evidence', label);
  assert.deepEqual(anyObservedBlockProfile.blockedCandidateHandles, [], label);
  assert.equal(anyObservedBlockProfile.unknownCandidateHandles.length, 1, label);
  assert.ok(anyObservedBlockProfile.unknownFields.some(row =>
    row.field === 'available'), label);
}

const staleBinding = descriptorAction({
  cooldownRemaining: 2,
  cooldownSourceState: 'number_positive',
  chargesRemaining: 0,
  chargesSourceState: 'number_zero',
  available: false,
  availableSourceState: 'boolean_false'
}, { staleMatch: true });
const staleResult = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
  hypothesisSet,
  actorId: 'actor',
  legalActions: [staleBinding],
  candidateSetProvider: () => ({ legalActions: [staleBinding], complete: true }),
  policyOptions
});
assert.equal(staleResult.observationCoverage.complete, false,
  'a descriptor from another match is not rebound to the current hypothesis cursor');
assert.equal(staleResult.recommendation.status, 'withheld_incomplete_readiness_evidence');
assert.equal(staleResult.readinessHypotheses[1].status, 'withheld_incomplete_readiness_evidence',
  'a stale positive cooldown cannot be treated as non-blocking readiness');
assert.equal(staleResult.readinessHypotheses[1].unknownCandidateHandles.length, 1);

const profileFields = [
  ['attackCore', 'attack_core_effective', 50, 'number_positive'],
  ['attackEquipment', 'equipment_attack', 0, 'number_zero'],
  ['petAttackContribution', 'pet_attack_contribution', 0, 'number_zero'],
  ['defenseCore', 'defense_core_effective', 10, 'number_positive'],
  ['defenseEquipment', 'equipment_defense', 0, 'number_zero'],
  ['petDefenseContribution', 'pet_defense_contribution', 0, 'number_zero'],
  ['petDefenseRaw', 'pet_defense_raw_total', 0, 'number_zero']
];
const mismatchedActorBaseline = structuredClone(baselineState);
const mismatchedActor = mismatchedActorBaseline.find(unit => unit.id === 'actor');
const mismatchedSourceFieldStates = {};
const mismatchedProfileFields = profileFields.map(([engineField, sourceField, value, state]) => {
  mismatchedActor[engineField] = value;
  mismatchedSourceFieldStates[sourceField] = state;
  return {
    engineField,
    sourceField,
    sourcePath: 'teams.ally.players_by_num.1.' + sourceField,
    state
  };
});
mismatchedActor.sourceFieldStates = mismatchedSourceFieldStates;
mismatchedActor.currentCombatProfile = {
  schema: 'veyra.current_viewer_combat_profile.r244.v1',
  source: 'pvp_battle_state.php',
  temporalScope: 'current_same_response_roster_snapshot',
  profileStage: 'current_effective_combat_channels',
  matchId: 82501,
  turnNo: 4,
  lastLogId: 41,
  actorUnitKey: 'different-actor-key',
  actorSide: 'ally',
  status: 'complete',
  combatStatChannelsComplete: true,
  fields: mismatchedProfileFields
};
const mismatchedActorHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
  matchId: 82501,
  turnNo: 4,
  actorId: 'actor',
  baselineState: mismatchedActorBaseline,
  sourceCursor: {
    sinceLogId: 40,
    lastLogId: 41,
    status: 'contiguous_response_batch_only'
  },
  hypothesisGroups: [{
    id: 'enemy-poison-clock',
    rationale: 'The current response cursor does not expose the enemy poison duration.',
    evidenceRefs: ['live-response:82501:log:41'],
    options: [
      {
        id: 'no-poison',
        assumption: 'No poison duration remains.',
        evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 0 }]
      },
      {
        id: 'one-turn',
        assumption: 'One poison turn remains.',
        evidenceClass: 'cross_source_inference',
        patches: [{ unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 1 }]
      }
    ]
  }]
});
const mismatchedActorKeyResult = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
  hypothesisSet: mismatchedActorHypothesisSet,
  actorId: 'actor',
  legalActions: [positiveCooldown],
  candidateSetProvider: () => ({ legalActions: [positiveCooldown], complete: true }),
  policyOptions
});
assert.equal(mismatchedActorKeyResult.observationCoverage.complete, false,
  'a descriptor whose battle key conflicts with the current actor profile is not consumed');
assert.equal(mismatchedActorKeyResult.recommendation.status, 'withheld_incomplete_readiness_evidence');
assert.equal(mismatchedActorKeyResult.readinessHypotheses[1].status, 'withheld_incomplete_readiness_evidence',
  'a mismatched actor profile cannot be treated as non-blocking readiness');
assert.equal(mismatchedActorKeyResult.readinessHypotheses[1].unknownCandidateHandles.length, 1);

let getterCalls = 0;
const hostile = descriptorAction({
  cooldownRemaining: 2,
  cooldownSourceState: 'number_positive',
  chargesRemaining: 2,
  chargesSourceState: 'number_positive',
  available: true,
  availableSourceState: 'boolean_true'
}, { accessorCooldown: true });
const metadata = hostile.currentViewerSkillDescriptor.descriptor.descriptorMetadata;
Object.defineProperty(metadata, 'cooldownRemaining', {
  enumerable: true,
  configurable: true,
  get() {
    getterCalls += 1;
    return 99;
  }
});
const hostileResult = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
  hypothesisSet,
  actorId: 'actor',
  legalActions: [hostile],
  policyOptions
});
assert.equal(getterCalls, 0,
  'readiness descriptor accessors are never invoked while deriving candidate observations');
assert.equal(hostileResult.observationCoverage.complete, false,
  'an accessor-backed readiness value remains unknown rather than a candidate block');
assert.equal(hostileResult.recommendation.status, 'withheld_incomplete_readiness_evidence');
assert.equal(hostileResult.readinessHypotheses[1].status, 'withheld_incomplete_readiness_evidence');
assert.equal(hostileResult.readinessHypotheses[1].unknownCandidateHandles.length, 1);

// The combined "any observed block" interpretation is disjunctive: one
// explicit cooldown/charge/availability blocker is sufficient even when
// sibling fields are unknown. Unknown fields remain visible and keep the
// overall recommendation withheld.
const positiveCooldownWithUnknownSiblings = descriptorAction({
  cooldownRemaining: 2,
  cooldownSourceState: 'number_positive',
  chargesRemaining: null,
  chargesSourceState: 'null',
  available: null,
  availableSourceState: 'null'
});
const partialBlockResult = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
  hypothesisSet,
  actorId: 'actor',
  legalActions: [positiveCooldownWithUnknownSiblings],
  candidateSetProvider: () => ({
    legalActions: [positiveCooldownWithUnknownSiblings],
    complete: true
  }),
  policyOptions
});
const partialAnyBlock = partialBlockResult.readinessHypotheses.find(row =>
  row.id === 'any_observed_block');
assert.equal(partialAnyBlock.status, 'withheld_all_candidates_blocked',
  'a known positive cooldown is sufficient for the combined block interpretation');
assert.deepEqual(partialAnyBlock.blockedCandidateHandles,
  [partialBlockResult.baselineAnalysis.ranking.rankedCandidates[0].candidateHandle]);
assert.deepEqual(partialAnyBlock.unknownCandidateHandles, [],
  'unknown siblings do not cancel a separately observed sufficient block');
assert.ok(partialAnyBlock.unknownFields.some(row => row.field === 'chargesRemaining'));
assert.ok(partialAnyBlock.unknownFields.some(row => row.field === 'available'));
assert.equal(partialBlockResult.observationCoverage.complete, false,
  'partial source knownness remains globally incomplete');
assert.equal(partialBlockResult.recommendation.status, 'withheld_incomplete_readiness_evidence',
  'a partial source receipt cannot produce a global recommendation');

// With no observed block, an unknown sibling field must still withhold the
// combined interpretation; it cannot be promoted to ready.
const noKnownBlockWithUnknownSiblings = descriptorAction({
  cooldownRemaining: 0,
  cooldownSourceState: 'number_zero',
  chargesRemaining: null,
  chargesSourceState: 'null',
  available: null,
  availableSourceState: 'null'
});
const noKnownBlockResult = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
  hypothesisSet,
  actorId: 'actor',
  legalActions: [noKnownBlockWithUnknownSiblings],
  candidateSetProvider: () => ({
    legalActions: [noKnownBlockWithUnknownSiblings],
    complete: true
  }),
  policyOptions
});
const noKnownBlockAny = noKnownBlockResult.readinessHypotheses.find(row =>
  row.id === 'any_observed_block');
assert.equal(noKnownBlockAny.status, 'withheld_incomplete_readiness_evidence');
assert.equal(noKnownBlockAny.unknownCandidateHandles.length, 1);
assert.deepEqual(noKnownBlockAny.blockedCandidateHandles, []);
assert.equal(noKnownBlockResult.recommendation.status, 'withheld_incomplete_readiness_evidence');

// The public DecisionKernel also exposes every surviving candidate in each
// readiness interpretation, not only the unique winner. Use two distinct but
// state-equivalent ally recipients so the Heal execution keys are different
// while the resulting mechanics-world scores are exactly tied.
const tieBaselineState = baselineState.map(unit => ({ ...unit }));
const matchingRecipient = tieBaselineState.find(unit => unit.id === 'recipient');
tieBaselineState.push({
  ...matchingRecipient,
  id: 'recipient-2',
  position: 3
});
const tieHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
  matchId: 82501,
  turnNo: 4,
  actorId: 'actor',
  baselineState: tieBaselineState,
  sourceCursor: {
    sinceLogId: 40,
    lastLogId: 41,
    status: 'contiguous_response_batch_only'
  },
  hypothesisGroups: [{
    id: 'enemy-poison-clock',
    rationale: 'The current response cursor does not expose the enemy poison duration.',
    evidenceRefs: ['live-response:82501:log:41'],
    options: [
      {
        id: 'no-poison',
        assumption: 'No poison duration remains.',
        evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 0 }]
      },
      {
        id: 'one-turn',
        assumption: 'One poison turn remains.',
        evidenceClass: 'cross_source_inference',
        patches: [{ unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 1 }]
      },
      {
        id: 'three-turns',
        assumption: 'Three poison turns remain.',
        evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 3 }]
      }
    ]
  }]
});
const rankedRecipientOne = {
  ...availableDescriptor,
  actionId: 'readiness-heal-recipient-one',
  targetId: 'recipient'
};
const rankedRecipientTwo = {
  ...descriptorAction({
    cooldownRemaining: 2,
    cooldownSourceState: 'number_positive',
    chargesRemaining: 2,
    chargesSourceState: 'number_positive',
    available: true,
    availableSourceState: 'boolean_true'
  }),
  actionId: 'readiness-heal-recipient-two',
  targetId: 'recipient-2'
};
const rankingResult = Consumer.scoreStrategicMovesAcrossReadinessHypothesisRankings({
  hypothesisSet: tieHypothesisSet,
  actorId: 'actor',
  legalActions: [rankedRecipientOne, rankedRecipientTwo],
  candidateSetProvider: () => ({
    legalActions: [rankedRecipientOne, rankedRecipientTwo],
    complete: true
  }),
  policyOptions
});
assert.equal(rankingResult.schema, Consumer.READINESS_RANKINGS_RESULT_SCHEMA);
assert.equal(rankingResult.liveSubmissionAuthorized, false);
assert.equal(rankingResult.probabilitiesAssigned, false);
assert.equal(rankingResult.readinessRankings.length, 5);
const ignoredRanking = rankingResult.readinessRankings.find(row => row.id === 'descriptor_ignored');
assert.equal(ignoredRanking.candidateRankings.length, 2);
assert.equal(ignoredRanking.candidateRankings.length, ignoredRanking.candidateCount);
assert.deepEqual(ignoredRanking.candidateRankings.map(row => row.candidateIndex), [0, 1],
  'readiness rankings retain zero-based ordinals into the exact baseline candidate array');
assert.equal(ignoredRanking.candidateRankings[0].worstCaseScore,
  ignoredRanking.candidateRankings[1].worstCaseScore,
  'two distinct action identities with identical Heal execution inputs must produce a deterministic score tie');
assert.deepEqual(ignoredRanking.candidateRankings.map(row => row.rank), [1, 1],
  'equal maximin scores share the same competition rank');
assert.deepEqual(ignoredRanking.candidateRankings.map(row => row.candidateHandle),
  rankingResult.baselineAnalysis.ranking.rankedCandidates.map(row => row.candidateHandle),
  'a tied score preserves the baseline candidate source order');
assert.equal(ignoredRanking.rankingMetric,
  'highest_worst_case_policy_score_across_mechanics_worlds');
assert.ok(ignoredRanking.candidateRankings.every(row =>
  typeof row.candidateHandle === 'string' && Number.isFinite(row.worstCaseScore)
    && Number.isSafeInteger(row.rank) && row.rank >= 1));
for (let index = 1; index < ignoredRanking.candidateRankings.length; index += 1) {
  assert.ok(ignoredRanking.candidateRankings[index - 1].worstCaseScore
    >= ignoredRanking.candidateRankings[index].worstCaseScore,
  'readiness candidates are ranked by descending robust mechanics-world score');
  if (ignoredRanking.candidateRankings[index - 1].worstCaseScore
      === ignoredRanking.candidateRankings[index].worstCaseScore) {
    assert.equal(ignoredRanking.candidateRankings[index - 1].rank,
      ignoredRanking.candidateRankings[index].rank,
      'equal candidate scores share a competition rank');
  }
}
const positiveCooldownRanking = rankingResult.readinessRankings.find(row =>
  row.id === 'positive_cooldown_blocks');
assert.equal(positiveCooldownRanking.candidateCount, 1);
assert.equal(positiveCooldownRanking.candidateRankings.length, 1);
assert.equal(positiveCooldownRanking.candidateRankings[0].rank, 1);
assert.equal(positiveCooldownRanking.blockedCandidateHandles.length, 1);
assert.equal(positiveCooldownRanking.candidateRankings.some(row =>
  positiveCooldownRanking.blockedCandidateHandles.includes(row.candidateHandle)), false,
  'an explicit positive cooldown blocks only the second tied candidate in its named interpretation');

// The browser transport already owns this exact mechanics ranking. Its
// readiness display projection must not invoke the world scorer again.
const reusedReadinessAnalysis =
  ConsumerModule.projectStrategicMovesAcrossReadinessHypothesesFromBaselineAnalysis(
    rankingResult.baselineAnalysis);
const reusedReadinessRankings =
  ReadinessRankings.projectStrategicMovesAcrossReadinessHypothesisRankings(
    reusedReadinessAnalysis);
assert.deepEqual(
  reusedReadinessRankings.readinessRankings.map(profile => ({
    id: profile.id,
    candidateRankings: profile.candidateRankings.map(row => ({
      candidateIndex: row.candidateIndex, rank: row.rank, worstCaseScore: row.worstCaseScore
    }))
  })),
  rankingResult.readinessRankings.map(profile => ({
    id: profile.id,
    candidateRankings: profile.candidateRankings.map(row => ({
      candidateIndex: row.candidateIndex, rank: row.rank, worstCaseScore: row.worstCaseScore
    }))
  })),
  'projection over the already-computed baseline ranking is identical to the standalone API result'
);
assert.equal(reusedReadinessRankings.liveSubmissionAuthorized, false);
assert.equal(reusedReadinessRankings.probabilitiesAssigned, false);

assert.equal(typeof ConsumerModule.selectRobustCandidateAcrossReadinessHypotheses, 'function');

// The readiness policy takes the intersection of all five unweighted
// interpretations. A candidate blocked by any interpretation is excluded;
// a remaining uniquely best Native candidate can still be selected.
const intersectionSelection =
  ConsumerModule.selectRobustCandidateAcrossReadinessHypotheses(reusedReadinessAnalysis);
assert.equal(intersectionSelection.schema,
  'veyra.strategic_current_viewer_readiness_hypothesis_selection.v2');
assert.equal(intersectionSelection.status, 'selected_robust_candidate');
assert.equal(intersectionSelection.commonCandidateCount, 1);
assert.equal(intersectionSelection.excludedCandidateCount, 1);
assert.equal(intersectionSelection.probabilitiesAssigned, false);
assert.equal(intersectionSelection.liveSubmissionAuthorized, false);

// Candidate intersection bookkeeping must remain correct if a page-controlled
// descriptor trap installs an inherited numeric setter before policy output.
const originalArrayIndexZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
let readinessArrayIndexSetterCalls = 0;
let poisonedArrayReadinessSelection;
try {
  Object.defineProperty(Array.prototype, '0', {
    configurable: true,
    set() { readinessArrayIndexSetterCalls += 1; }
  });
  poisonedArrayReadinessSelection =
    ConsumerModule.selectRobustCandidateAcrossReadinessHypotheses(reusedReadinessAnalysis);
} finally {
  if (originalArrayIndexZero) {
    Object.defineProperty(Array.prototype, '0', originalArrayIndexZero);
  } else {
    delete Array.prototype[0];
  }
}
assert.equal(readinessArrayIndexSetterCalls, 0,
  'readiness intersection and published profile IDs must define own array slots');
assert.equal(poisonedArrayReadinessSelection.status, 'selected_robust_candidate');
assert.equal(poisonedArrayReadinessSelection.candidateHandle, intersectionSelection.candidateHandle);

const intersectionCandidate = rankingResult.baselineAnalysis.ranking.rankedCandidates.find(row =>
  row.candidateHandle === intersectionSelection.candidateHandle);
assert.ok(intersectionCandidate);
assert.equal(intersectionSelection.executionKey,
  LiveHypothesis.candidateExecutionIdentity(rankedRecipientOne),
  'the robust choice resolves to the exact first Native action, not a synthesized descriptor action');

// A complete descriptor with an explicitly positive cooldown has no candidate
// in the all-interpretations intersection. The policy withholds rather than
// silently falling back to the descriptor-ignored action.
const positiveCooldownSelection =
  ConsumerModule.selectRobustCandidateAcrossReadinessHypotheses(cooldownResult);
assert.equal(positiveCooldownSelection.status,
  'withheld_no_candidate_common_to_all_interpretations');
assert.equal(positiveCooldownSelection.candidateHandle, null);
assert.equal(positiveCooldownSelection.liveSubmissionAuthorized, false);

// One candidate may be excluded by several independent readiness profiles.
// The selector must validate its membership against the immutable all-world
// candidate set, not against an intersection map already mutated by an earlier
// profile; repeated blocking is expected, not malformed evidence.
{
  const blockedAcrossProfiles = {
    ...descriptorAction({
      cooldownRemaining: 2,
      cooldownSourceState: 'number_positive',
      chargesRemaining: 0,
      chargesSourceState: 'number_zero',
      available: false,
      availableSourceState: 'boolean_false'
    }),
    actionId: 'readiness-blocked-across-profiles',
    targetId: 'recipient'
  };
  const blockedAnalysis = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
    hypothesisSet: tieHypothesisSet,
    actorId: 'actor',
    legalActions: [blockedAcrossProfiles],
    candidateSetProvider: () => ({ legalActions: [blockedAcrossProfiles], complete: true }),
    policyOptions
  });
  const byId = Object.fromEntries(blockedAnalysis.readinessHypotheses.map(profile =>
    [profile.id, profile]));
  for (const profileId of [
    'positive_cooldown_blocks',
    'zero_charges_blocks',
    'explicit_unavailable_blocks',
    'any_observed_block'
  ]) {
    assert.deepEqual(byId[profileId].blockedCandidateHandles, [
      blockedAnalysis.baselineAnalysis.ranking.rankedCandidates[0].candidateHandle
    ]);
  }
  const blockedSelection =
    Consumer.selectRobustCandidateAcrossReadinessHypotheses(blockedAnalysis);
  assert.equal(blockedSelection.status, 'withheld_no_candidate_common_to_all_interpretations');
  assert.equal(blockedSelection.reasonCode,
    'every_all_world_candidate_is_blocked_in_at_least_one_readiness_interpretation');
  assert.equal(blockedSelection.candidateCount, 1);
  assert.equal(blockedSelection.commonCandidateCount, 0);
  assert.equal(blockedSelection.liveSubmissionAuthorized, false);
}

// Two equally scored candidates that both survive every interpretation are
// still ambiguous; no array order is used as a strategic tie-break.
const rankedRecipientTwoReady = {
  ...descriptorAction({
    cooldownRemaining: 0,
    cooldownSourceState: 'number_zero',
    chargesRemaining: 2,
    chargesSourceState: 'number_positive',
    available: true,
    availableSourceState: 'boolean_true'
  }),
  actionId: 'readiness-heal-recipient-two-ready',
  targetId: 'recipient-2'
};
const tiedReadyRanking = Consumer.scoreStrategicMovesAcrossReadinessHypothesisRankings({
  hypothesisSet: tieHypothesisSet,
  actorId: 'actor',
  legalActions: [rankedRecipientOne, rankedRecipientTwoReady],
  candidateSetProvider: () => ({
    legalActions: [rankedRecipientOne, rankedRecipientTwoReady],
    complete: true
  }),
  policyOptions
});
const tiedReadyAnalysis =
  ConsumerModule.projectStrategicMovesAcrossReadinessHypothesesFromBaselineAnalysis(
    tiedReadyRanking.baselineAnalysis);
const tiedReadySelection =
  ConsumerModule.selectRobustCandidateAcrossReadinessHypotheses(tiedReadyAnalysis);
assert.equal(tiedReadySelection.status, 'withheld_robust_candidate_tie');
assert.equal(tiedReadySelection.commonCandidateCount, 2);
assert.equal(tiedReadySelection.candidateHandle, null);
assert.equal(tiedReadySelection.liveSubmissionAuthorized, false);

// The per-mechanics-world provider may propose a union whose members are not
// present in every world. A candidate present, scored and readiness-observed in
// every world must remain selectable; a second candidate that exists in only
// one world must stay in the union diagnostics but be excluded from the robust
// readiness intersection.
{
  const partialWorldReadiness = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
    hypothesisSet: tieHypothesisSet,
    actorId: 'actor',
    legalActions: [rankedRecipientOne, rankedRecipientTwoReady],
    candidateSetProvider({ worldIndex }) {
      return {
        legalActions: worldIndex === 1
          ? [rankedRecipientOne, rankedRecipientTwoReady]
          : [rankedRecipientOne],
        complete: true
      };
    },
    policyOptions
  });
  const ranking = partialWorldReadiness.baselineAnalysis.ranking;
  assert.equal(ranking.candidateSetCoverage.complete, true);
  assert.equal(ranking.candidateSetCoverage.variesAcrossWorlds, true);
  assert.equal(ranking.rankedCandidates.length, 2);
  const common = ranking.rankedCandidates.find(row =>
    row.availability.presentWorldCount === 3);
  const partial = ranking.rankedCandidates.find(row =>
    row.availability.presentWorldCount === 1);
  assert.ok(common && partial);
  assert.deepEqual(common.availability.presentWorldIndexes, [0, 1, 2]);
  assert.deepEqual(partial.availability.presentWorldIndexes, [1]);
  assert.deepEqual(partial.availability.absentWorldIndexes, [0, 2]);

  assert.equal(partialWorldReadiness.observationCoverage.complete, true,
    'complete per-world candidate coverage can coexist with a world-specific union member');
  assert.equal(partialWorldReadiness.observationCoverage.candidateSetStableAcrossMechanicsWorlds, false,
    'the receipt continues to report that candidate sets vary by mechanics world');
  assert.equal(partialWorldReadiness.observationCoverage.totalCandidateCount, 2);
  assert.equal(partialWorldReadiness.observationCoverage.boundCandidateCount, 1);
  assert.equal(partialWorldReadiness.observationCoverage.fullyObservedCandidateCount, 1);
  assert.equal(partialWorldReadiness.observationCoverage.mechanicsExcludedCandidateCount, 1);
  assert.deepEqual(partialWorldReadiness.observationCoverage.mechanicsExcludedCandidateHandles,
    [partial.candidateHandle]);
  assert.deepEqual(partialWorldReadiness.observationCoverage.unknownFields, []);

  for (const profile of partialWorldReadiness.readinessHypotheses) {
    assert.equal(profile.candidateCount, 1);
    assert.deepEqual(profile.mechanicsExcludedCandidateHandles, [partial.candidateHandle]);
    assert.deepEqual(profile.unknownCandidateHandles, []);
    assert.deepEqual(profile.unscoredCandidateHandles, []);
  }

  const partialWorldRankings =
    ReadinessRankings.projectStrategicMovesAcrossReadinessHypothesisRankings(partialWorldReadiness);
  for (const profile of partialWorldRankings.readinessRankings) {
    assert.equal(profile.candidateCount, 1);
    assert.equal(profile.candidateRankings.length, 1);
    assert.equal(profile.candidateRankings[0].candidateHandle, common.candidateHandle,
      'R422 ranking must not try to rank a candidate absent from some mechanics worlds');
  }

  const partialWorldSelection =
    Consumer.selectRobustCandidateAcrossReadinessHypotheses(partialWorldReadiness);
  assert.equal(partialWorldSelection.status, 'selected_robust_candidate');
  assert.equal(partialWorldSelection.candidateHandle, common.candidateHandle);
  assert.equal(partialWorldSelection.candidateCount, 2,
    'the selection receipt counts the union rather than silently deleting partial-world candidates');
  assert.equal(partialWorldSelection.commonCandidateCount, 1);
  assert.equal(partialWorldSelection.excludedCandidateCount, 1);
  assert.equal(partialWorldSelection.mechanicsExcludedCandidateCount, 1);
  assert.equal(partialWorldSelection.probabilitiesAssigned, false);
  assert.equal(partialWorldSelection.liveSubmissionAuthorized, false);

  // The per-candidate presence rows are bound to the exact canonical world
  // identities. A forged or stale scenario ID cannot manufacture a common
  // candidate by editing only the availability projection.
  const mismatchedScenarioReceipt = structuredClone(partialWorldReadiness);
  const mismatchedCandidate = mismatchedScenarioReceipt.baselineAnalysis.ranking.rankedCandidates
    .find(row => row.availability.presentWorldCount === 3);
  mismatchedCandidate.availabilityByWorld[0].scenarioId = 'unrelated-mechanics-world';
  const mismatchedScenarioSelection =
    Consumer.selectRobustCandidateAcrossReadinessHypotheses(mismatchedScenarioReceipt);
  assert.equal(mismatchedScenarioSelection.status, 'withheld_incomplete_candidate_coverage');
  assert.equal(mismatchedScenarioSelection.reasonCode,
    'native_candidate_identity_or_mechanics_coverage_unstable');
  assert.equal(mismatchedScenarioSelection.candidateHandle, null);
}

// When the union contains only candidates present in subsets of mechanics
// worlds, no candidate may be promoted to an all-world readiness choice.
{
  const noCommonWorldReadiness = Consumer.scoreStrategicMovesAcrossReadinessHypotheses({
    hypothesisSet: tieHypothesisSet,
    actorId: 'actor',
    legalActions: [rankedRecipientOne, rankedRecipientTwoReady],
    candidateSetProvider({ worldIndex }) {
      return {
        legalActions: worldIndex === 0 ? [rankedRecipientOne]
          : worldIndex === 1 ? [rankedRecipientOne, rankedRecipientTwoReady]
            : [rankedRecipientTwoReady],
        complete: true
      };
    },
    policyOptions
  });
  assert.equal(noCommonWorldReadiness.observationCoverage.complete, true);
  assert.equal(noCommonWorldReadiness.observationCoverage.mechanicsExcludedCandidateCount, 2);
  assert.equal(noCommonWorldReadiness.observationCoverage.boundCandidateCount, 0);
  const noCommonSelection =
    Consumer.selectRobustCandidateAcrossReadinessHypotheses(noCommonWorldReadiness);
  assert.equal(noCommonSelection.status, 'withheld_no_candidate_common_to_all_mechanics_worlds');
  assert.equal(noCommonSelection.candidateHandle, null);
  assert.equal(noCommonSelection.candidateCount, 2);
  assert.equal(noCommonSelection.mechanicsExcludedCandidateCount, 2);
  assert.equal(noCommonSelection.liveSubmissionAuthorized, false);
}

// Unknown readiness stays diagnostic. It is neither promoted to ready nor
// turned into a synthetic block that would discard a Native candidate.
const incompleteReadinessSelection =
  ConsumerModule.selectRobustCandidateAcrossReadinessHypotheses(noKnownBlockResult);
assert.equal(incompleteReadinessSelection.status, 'withheld_incomplete_readiness_evidence');
assert.equal(incompleteReadinessSelection.candidateHandle, null);
assert.equal(incompleteReadinessSelection.probabilitiesAssigned, false);


// Readiness order is score-sorted, but each displayed ordinal must continue
// to address the original current-response candidate array, not the sorted
// row position. This catches an easy-to-miss identity swap when scores differ.
const reorderedProjection = ReadinessRankings.projectStrategicMovesAcrossReadinessHypothesisRankings({
  status:'withheld_readiness_interpretation_sensitivity',
  source:'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
  authority:'observational_only_not_legality',
  readinessHypotheses:[{
    id:'descriptor_ignored',
    candidateCount:2,
    blockedCandidateHandles:[],
    unknownCandidateHandles:[],
    unscoredCandidateHandles:[]
  }],
  baselineAnalysis:{
    ranking:{
      // LiveHypothesis returns this array score-sorted. inputOrder is the
      // stable ordinal into the original current-response candidate union.
      rankedCandidates:[
        {candidateHandle:'candidate:1',status:'ranked',worstCaseScore:0.8,inputOrder:1},
        {candidateHandle:'candidate:0',status:'ranked',worstCaseScore:0.2,inputOrder:0}
      ]
    }
  }
});
assert.deepEqual(
  reorderedProjection.readinessRankings[0].candidateRankings.map(row => [
    row.candidateHandle, row.candidateIndex, row.rank
  ]),
  [['candidate:1',1,1],['candidate:0',0,2]],
  'score sorting never changes the source-array ordinal used to resolve a candidate'
);


// Page code may install inherited numeric setters on Array.prototype. The
// projection must publish every slot it creates with captured defineProperty,
// including merge-sort buffers and the result arrays.
{
  const originalIndexZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  let inheritedSetterCalls = 0;
  let setterSafeProjection;
  Object.defineProperty(Array.prototype, '0', {
    configurable: true,
    enumerable: false,
    get() { return undefined; },
    set() { inheritedSetterCalls += 1; }
  });
  try {
    setterSafeProjection =
      ReadinessRankings.projectStrategicMovesAcrossReadinessHypothesisRankings({
        status: 'withheld_readiness_interpretation_sensitivity',
        source: 'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
        authority: 'observational_only_not_legality',
        readinessHypotheses: [{
          id: 'descriptor_ignored',
          candidateCount: 2,
          blockedCandidateHandles: [],
          unknownCandidateHandles: [],
          unscoredCandidateHandles: []
        }],
        baselineAnalysis: {
          ranking: {
            rankedCandidates: [
              {candidateHandle:'candidate:1',status:'ranked',worstCaseScore:0.8,inputOrder:1},
              {candidateHandle:'candidate:0',status:'ranked',worstCaseScore:0.2,inputOrder:0}
            ]
          }
        }
      });
  } finally {
    if (originalIndexZero) Object.defineProperty(Array.prototype, '0', originalIndexZero);
    else delete Array.prototype[0];
  }
  assert.equal(inheritedSetterCalls, 0,
    'readiness projection must not dispatch through inherited numeric setters');
  const setterSafeRows = setterSafeProjection.readinessRankings[0].candidateRankings;
  assert.deepEqual(setterSafeRows.map(row => [
    row.candidateHandle, row.candidateIndex, row.rank
  ]), [['candidate:1',1,1],['candidate:0',0,2]],
  'setter-safe array publication preserves exact candidate ordinals and ranking');
  assert.equal(Object.prototype.hasOwnProperty.call(setterSafeProjection.readinessRankings, '0'), true);
  assert.equal(Object.prototype.hasOwnProperty.call(setterSafeRows, '0'), true);
  assert.equal(Object.prototype.hasOwnProperty.call(setterSafeRows, '1'), true);
}

for (const rankedCandidates of [
  [{ candidateHandle: 'candidate:0', status: 'ranked', worstCaseScore: 0.5, inputOrder: 1 }],
  [
    { candidateHandle: 'candidate:0', status: 'ranked', worstCaseScore: 0.5, inputOrder: 0 },
    { candidateHandle: 'candidate:1', status: 'ranked', worstCaseScore: 0.4, inputOrder: 0 }
  ]
]) {
  assert.throws(() => ReadinessRankings.projectStrategicMovesAcrossReadinessHypothesisRankings({
    status: 'withheld_readiness_interpretation_sensitivity',
    source: 'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
    authority: 'observational_only_not_legality',
    readinessHypotheses: [{
      id: 'descriptor_ignored',
      candidateCount: rankedCandidates.length,
      blockedCandidateHandles: [],
      unknownCandidateHandles: [],
      unscoredCandidateHandles: []
    }],
    baselineAnalysis: { ranking: { rankedCandidates } }
  }), error => error?.code === 'R422_READINESS_RANKING_CANDIDATE_IDENTITY_INVALID',
  'source candidate ordinals must be unique and within the original candidate-union length');
}

console.log('R422 current-viewer readiness hypothesis consumer passed: exact response binding, projection reuse, source-ordinal identity, unweighted readiness sensitivity, unknown-state abstention, no inferred legality or live submission');
