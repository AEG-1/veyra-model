'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const effects = require('../src/core/effects.js');
const NativeTransition = require('../src/core/native_transition.js');
const NativeTokenTransitionContract = require('../src/core/native_token_transition_contract.js');
const StrategicPolicy = require('../src/strategy/strategic_policy.js');
const skillRules = require('../src/core/skill_rules.js');
const { RandomStream } = require('../src/core/random_triggers.js');
const { readAdvancedResource } = require('../src/core/advanced_resource.js');
const { isDeepStrictEqual } = require('../src/core/deep_equal.js');
const NATIVE_TOKEN_TRANSITION_FIELDS_FOR_TEST = NativeTokenTransitionContract.FIELDS;

function makeRoster({ tokensMax = 40 } = {}) {
  return [
    effects.makeCombatant({
      id: 'token-ledger-owner', side: 'ally', class: 'Cleric',
      hp: 1000, maxHP: 1000, tokens: 10, tokensMax,
      resource: 0, resourceMax: 100, advancedResourceName: 'Grace'
    }),
    effects.makeCombatant({
      id: 'token-ledger-target', side: 'enemy', class: 'Warrior',
      hp: 1000, maxHP: 1000, tokens: 20, tokensMax: 40,
      resource: 0, resourceMax: 100, advancedResourceName: 'Rage'
    })
  ];
}

// The Native→Effects branding clone must not reconstruct either the outer
// participants array or a nested Aegis ledger through an inherited page setter.
// Both source arrays and records are ordinary own-data values before poisoning.
{
  const link = {
    protectorId: 'clone-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  };
  const sourceLedger = [link];
  const sparseTimeline = new Array(3);
  sparseTimeline[1] = 'observed';
  const participant = {
    id: 'clone-recipient',
    side: 'ally',
    hp: 900,
    maxHP: 1000,
    alive: true,
    aegisProtections: sourceLedger,
    sparseTimeline
  };
  const participants = [participant];
  const originalArrayZeroDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayLengthDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'length');
  let setterCalls = 0;
  let cloned = null;
  let failure = null;
  try {
    Object.defineProperty(Array.prototype, '0', {
      configurable: true,
      enumerable: false,
      set() { setterCalls += 1; }
    });
    cloned = effects.cloneAegisEngineOwnedCombatants(participants);
  } catch (error) {
    failure = error;
  } finally {
    if (originalArrayZeroDescriptor) {
      Object.defineProperty(Array.prototype, '0', originalArrayZeroDescriptor);
    } else {
      delete Array.prototype[0];
    }
    Object.defineProperty(Array.prototype, 'length', originalArrayLengthDescriptor);
  }

  assert.equal(failure, null,
    'Aegis Engine snapshot cloning must survive a poisoned inherited numeric setter');
  assert.equal(setterCalls, 0,
    'outer participant and nested Aegis ledger slots must be created as own data properties');
  assert.notStrictEqual(cloned, participants);
  assert.notStrictEqual(cloned[0], participant);
  assert.notStrictEqual(cloned[0].aegisProtections, sourceLedger);
  assert.notStrictEqual(cloned[0].aegisProtections[0], link);
  assert.deepEqual(cloned[0].aegisProtections, [link],
    'nested Aegis link fields and source provenance remain unchanged');
  assert.equal(cloned[0].sparseTimeline.length, 3,
    'nested sparse-array length is preserved exactly');
  assert.equal(Object.prototype.hasOwnProperty.call(cloned[0].sparseTimeline, '0'), false);
  assert.equal(cloned[0].sparseTimeline[1], 'observed');
  assert.equal(Object.prototype.hasOwnProperty.call(cloned[0].sparseTimeline, '2'), false,
    'interior and trailing holes remain holes rather than inherited or default values');
  assert.strictEqual(effects.validateAegisProtectionState(cloned[0]), cloned[0].aegisProtections,
    'the cloned ledger is valid and branded for the detached Engine preview');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '0'), originalArrayZeroDescriptor,
    'restore the exact original inherited numeric-index descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'length'), originalArrayLengthDescriptor,
    'restore Array.prototype length after the temporary numeric index setter');
}

function action() {
  return {
    actorId: 'token-ledger-owner',
    targetId: 'token-ledger-target',
    skill: skillRules.getSkill('Heal'),
    turnBonus: 0,
    resourceTransition: null,
    tokenTransition: {
      cost: 5,
      gain: 4,
      max: 40,
      costPhase: 'after_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  };
}

function transitionWith(resolver) {
  return NativeTransition.createNativeActionTransition({
    actionResolvers: { Heal: resolver }
  });
}

function execute(resolver, options = {}) {
  const roster = makeRoster(options);
  const result = transitionWith(resolver)(roster, action(), {
    rng: new RandomStream(731), eventKey: 'native-token-ledger-contract'
  });
  return { roster, result };
}

function noMutationResolver({ state }) {
  return { afterState: state.slice(), mutations: [], uncertainty: [] };
}

// A subsequent Native candidate must consume the previous action's settled
// balance, not the earlier decision snapshot. Heal settles 10 - 5 + 4 = 9;
// a following canonical Revive costs 10 and must therefore be rejected
// before its resolver runs. The original caller-owned root remains unchanged.
{
  const initialRoster = makeRoster();
  const initialRosterSnapshot = structuredClone(initialRoster);
  let healResolverCalls = 0;
  const healTransition = transitionWith(({ state }) => {
    healResolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  });
  const healResult = healTransition(initialRoster, action(), {
    rng: new RandomStream(760), eventKey: 'native-token-sequential-heal-settlement'
  });

  assert.equal(healResolverCalls, 1);
  assert.deepEqual(initialRoster, initialRosterSnapshot,
    'the first Native transition leaves the entire caller-owned input roster unchanged');
  assert.equal(healResult.afterState[0].tokens, 9,
    'the first action publishes the canonical settled balance');

  const nextAction = {
    actorId: 'token-ledger-owner',
    targetId: 'token-ledger-target',
    skill: skillRules.getSkill('Revive'),
    turnBonus: 0,
    resourceTransition: null,
    tokenTransition: {
      cost: 10,
      gain: 0,
      max: 40,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  };
  const staleSnapshotPreparation = NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: nextAction.tokenTransition,
    skillName: 'Revive',
    canonicalCost: nextAction.skill.cost,
    suppliedSkillCost: nextAction.skill.cost,
    suppliedSkillCostDeclared: true,
    allowCustomResolver: true,
    actorId: nextAction.actorId,
    actorTokens: initialRoster[0].tokens,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: 40
  });
  const settledPreparation = NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: nextAction.tokenTransition,
    skillName: 'Revive',
    canonicalCost: nextAction.skill.cost,
    suppliedSkillCost: nextAction.skill.cost,
    suppliedSkillCostDeclared: true,
    allowCustomResolver: true,
    actorId: nextAction.actorId,
    actorTokens: healResult.afterState[0].tokens,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: 40
  });
  assert.equal(staleSnapshotPreparation.affordable, true,
    'the pre-action balance would incorrectly admit Revive at exactly 10 tokens');
  assert.equal(settledPreparation.affordable, false,
    'the settled post-Heal balance of 9 correctly fails the 10-token readiness check');

  let reviveResolverCalls = 0;
  const reviveTransition = NativeTransition.createNativeActionTransition({
    actionResolvers: {
      Revive({ state }) {
        reviveResolverCalls += 1;
        return { afterState: state.slice(), mutations: [], uncertainty: [] };
      }
    }
  });
  const settledRosterBeforeNextDecision = effects.cloneNativeSnapshotCombatants(healResult.afterState);
  assert.throws(() => reviveTransition(healResult.afterState, nextAction, {
    rng: new RandomStream(761), eventKey: 'native-token-sequential-revive-shortfall'
  }), error => error?.code === 'STRATEGY_TOKEN_COST_UNAFFORDABLE',
  'the next Native action preflight rejects against the previous action\'s settled ledger');
  assert.equal(reviveResolverCalls, 0,
    'an unaffordable next action is rejected before any resolver or side effect');
  assert.deepEqual(healResult.afterState, settledRosterBeforeNextDecision,
    'a rejected next decision preserves the previously committed settled roster exactly');
}

// Both maintained consumers share this pure post-action projection. Exercise
// cost phases, survival gating, cap headroom and safe-integer overflow here;
// the Native and StrategicPolicy integration checks below then prove both
// callers publish the same projected settlement without mutating the root.
{
  const beforeAction = NativeTokenTransitionContract.calculateNativeTokenSettlement({
    before: 10, cost: 5, costPhase: 'before_action', gain: 4, max: 40,
    gainOnlyIfActorAlive: true, actorAlive: true
  });
  const afterAction = NativeTokenTransitionContract.calculateNativeTokenSettlement({
    before: 10, cost: 5, costPhase: 'after_action', gain: 4, max: 40,
    gainOnlyIfActorAlive: true, actorAlive: true
  });
  assert.deepEqual({
    before: beforeAction.before,
    cost: beforeAction.cost,
    costPhase: beforeAction.costPhase,
    afterCost: beforeAction.afterCost,
    expectedTokensAtSettlement: beforeAction.expectedTokensAtSettlement,
    requestedGain: beforeAction.requestedGain,
    eligibleGain: beforeAction.eligibleGain,
    gainAllowed: beforeAction.gainAllowed,
    appliedGain: beforeAction.appliedGain,
    overflow: beforeAction.overflow,
    after: beforeAction.after,
    max: beforeAction.max
  }, {
    before: 10, cost: 5, costPhase: 'before_action', afterCost: 5,
    expectedTokensAtSettlement: 5, requestedGain: 4, eligibleGain: 4,
    gainAllowed: true, appliedGain: 4, overflow: 0, after: 9, max: 40
  }, 'before-action settlement subtracts cost before the resolver and applies the gain once');
  assert.deepEqual({
    before: afterAction.before,
    cost: afterAction.cost,
    costPhase: afterAction.costPhase,
    afterCost: afterAction.afterCost,
    expectedTokensAtSettlement: afterAction.expectedTokensAtSettlement,
    requestedGain: afterAction.requestedGain,
    eligibleGain: afterAction.eligibleGain,
    gainAllowed: afterAction.gainAllowed,
    appliedGain: afterAction.appliedGain,
    overflow: afterAction.overflow,
    after: afterAction.after,
    max: afterAction.max
  }, {
    before: 10, cost: 5, costPhase: 'after_action', afterCost: 5,
    expectedTokensAtSettlement: 10, requestedGain: 4, eligibleGain: 4,
    gainAllowed: true, appliedGain: 4, overflow: 0, after: 9, max: 40
  }, 'after-action settlement keeps the pre-cost balance through the resolver and converges to the same result');

  const actorDies = NativeTokenTransitionContract.calculateNativeTokenSettlement({
    before: 10, cost: 5, costPhase: 'after_action', gain: 4, max: 40,
    gainOnlyIfActorAlive: true, actorAlive: false
  });
  assert.deepEqual({
    requestedGain: actorDies.requestedGain,
    eligibleGain: actorDies.eligibleGain,
    gainAllowed: actorDies.gainAllowed,
    appliedGain: actorDies.appliedGain,
    after: actorDies.after
  }, { requestedGain: 4, eligibleGain: 0, gainAllowed: false, appliedGain: 0, after: 5 },
  'a confirmed post-action death suppresses only the gated gain after the canonical debit');

  const capped = NativeTokenTransitionContract.calculateNativeTokenSettlement({
    before: 39, cost: 5, costPhase: 'before_action', gain: 25, max: 40,
    gainOnlyIfActorAlive: true, actorAlive: true
  });
  assert.deepEqual({
    afterCost: capped.afterCost,
    eligibleGain: capped.eligibleGain,
    appliedGain: capped.appliedGain,
    overflow: capped.overflow,
    after: capped.after
  }, { afterCost: 34, eligibleGain: 25, appliedGain: 6, overflow: 19, after: 40 },
  'cap headroom is shared and overflow is computed from the gain actually eligible after the life gate');

  const maxSafe = Number.MAX_SAFE_INTEGER;
  const extreme = NativeTokenTransitionContract.calculateNativeTokenSettlement({
    before: maxSafe, cost: 0, costPhase: 'after_action', gain: maxSafe, max: maxSafe,
    gainOnlyIfActorAlive: true, actorAlive: true
  });
  assert.deepEqual({
    after: extreme.after, appliedGain: extreme.appliedGain, overflow: extreme.overflow
  }, { after: maxSafe, appliedGain: 0, overflow: maxSafe },
  'settlement computes headroom by subtraction instead of overflowing an intermediate balance-plus-gain sum');

  assert.throws(() => NativeTokenTransitionContract.calculateNativeTokenSettlement({
    before: 10, cost: 5, costPhase: 'after_action', gain: 4, max: 40,
    gainOnlyIfActorAlive: true, actorAlive: null
  }), error => error?.code === 'STRATEGY_TOKEN_SETTLEMENT_INPUT_INVALID'
      && error.field === 'actorAlive' && error.reason === 'not_boolean',
  'an unknown post-action life observation is not treated as a confirmed death');
}

// StrategicPolicy has a separate deterministic simulator settlement path.
// It must enforce the same R244 decision-time readiness receipt before its
// resolver can see the working roster; it must not rank a stale candidate.
{
  const roster = makeRoster();
  const supplied = action();
  // This synthetic decision-bound action represents the real R244 provider
  // envelope; keep the generic offline action() fixture's gain/phase variants
  // intact for the separate Native simulator transaction tests below.
  supplied.tokenTransition = {
    cost: 5,
    gain: 0,
    max: 40,
    costPhase: 'before_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  };
  const descriptorSource = 'test-fixture/current-viewer-descriptor';
  const descriptorIdentity = {
    matchId: 'policy-token-readiness',
    lastLogId: 12,
    turnNo: 4,
    actorBattleKey: 'ally:1',
    viewerSide: 'ally'
  };
  const descriptorSourceFields = [
    'cost', 'id', 'name', 'requires_full_resource', 'resource_cost', 'target'
  ];
  supplied.currentViewerSkillDescriptor = {
    schema: 'veyra.current_viewer_skill_descriptor_binding.r420.v1',
    source: descriptorSource,
    identity: structuredClone(descriptorIdentity),
    descriptor: {
      id: 'token-readiness-heal',
      name: 'Heal',
      targetType: 'ally_alive',
      tokenCost: null,
      resourceCost: 0,
      requiresFullResource: false,
      descriptorMetadata: {
        schema: 'veyra.current_viewer_skill_descriptor_metadata.r422.v2',
        descriptorSchema: 'legacy',
        sourceFieldsPresent: descriptorSourceFields.slice(),
        rawDescriptor: {
          id: 'token-readiness-heal',
          name: 'Heal',
          target: 'ally_alive',
          cost: 5,
          resource_cost: 0,
          requires_full_resource: 0
        }
      }
    },
    limitations: []
  };
  supplied.legalityEvidence = {
    runtimeDecisionBinding: {
      decisionKey: 'policy-token-readiness:decision:1:token-ledger-owner:aaaaaaaaaaaaaaaaaaaaaaaa',
      decisionStateSha256: 'a'.repeat(64),
      invocation: 1,
      providerId: 'veyra-r244-current-viewer-me-skills-v1',
      providerConfigSha256: 'b'.repeat(64)
    },
    currentViewerSkillDescriptor: {
      source: descriptorSource,
      identity: structuredClone(descriptorIdentity),
      descriptorSchema: 'legacy',
      sourceFieldsPresent: descriptorSourceFields.slice()
    },
    tokenCost: {
      source: 'data/skill_book.json',
      authority: 'canonical_fixed_game_rule',
      readiness: {
        status: 'satisfied',
        currentTokens: 9,
        requiredTokens: 5,
        remainingAfterCost: 4,
        evidence: [
          'data/skill_book.json',
          'data/skill_cost_reference_2026-11-06.json'
        ]
      }
    }
  };
  // A token-source Proxy trap can install an inherited setter while the
  // readiness read set is being captured. Its private maps must still receive
  // own data entries rather than dispatching through Object.prototype.
  {
    const setterAction = structuredClone(supplied);
    const backing = { ...supplied.tokenTransition };
    const originalCostDescriptor = Object.getOwnPropertyDescriptor(Object.prototype, 'cost');
    const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
    const nativeDefineProperty = Object.defineProperty;
    let setterInstalled = false;
    let setterCalls = 0;
    const proxyLedger = new Proxy(backing, {
      getOwnPropertyDescriptor(target, field) {
        const descriptor = nativeGetOwnPropertyDescriptor(target, field);
        if (field === 'cost' && !setterInstalled) {
          setterInstalled = true;
          nativeDefineProperty(Object.prototype, 'cost', {
            configurable: true,
            enumerable: false,
            set() {
              setterCalls += 1;
              throw new Error('private token read-set map must not dispatch inherited cost setter');
            }
          });
        }
        return descriptor;
      }
    });
    setterAction.tokenTransition = proxyLedger;
    let result = false;
    let failure = null;
    try {
      result = NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
        action: setterAction,
        transition: {
          before: 9,
          cost: 5,
          afterCost: 4,
          gain: 0,
          max: 40,
          costPhase: 'before_action',
          gainPhase: 'after_action',
          gainOnlyIfActorAlive: true
        }
      });
    } catch (error) {
      failure = error;
    } finally {
      if (originalCostDescriptor) {
        nativeDefineProperty(Object.prototype, 'cost', originalCostDescriptor);
      } else {
        delete Object.prototype.cost;
      }
    }
    assert.equal(setterInstalled, true,
      'the source field reflection callback must install the inherited setter during snapshot capture');
    assert.equal(failure, null,
      'a valid R244 token read set must survive the callback-installed inherited setter');
    assert.equal(result, true,
      'own-data snapshot materialization must preserve the validated token transition');
    assert.equal(setterCalls, 0,
      'neither private values nor descriptor maps may dispatch through Object.prototype.cost');
    assert.deepEqual(
      Object.getOwnPropertyDescriptor(Object.prototype, 'cost'),
      originalCostDescriptor,
      'restore the exact original Object.prototype.cost descriptor'
    );
  }

  let resolverCalls = 0;
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: { combatants: roster },
    actorId: 'token-ledger-owner',
    legalActions: [supplied],
    actionResolvers: {
      Heal(args) {
        resolverCalls += 1;
        return noMutationResolver(args);
      }
    },
    luckSamples: 0
  }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
    && error.field === 'readiness.currentTokens',
  'deterministic policy must reject a stale R244 readiness receipt before simulation');
  assert.equal(resolverCalls, 0,
    'a stale decision-time token receipt must not invoke the deterministic policy resolver');
  assert.equal(roster[0].tokens, 10,
    'rejected policy readiness must leave the input roster untouched');

  // A null token ledger must not short-circuit partial-pair validation. This
  // regression isolates the identity-only half after the Engine binding has
  // been stripped: StrategicPolicy must reject before invoking a resolver.
  const identityOnlyWithoutLedger = structuredClone(supplied);
  identityOnlyWithoutLedger.tokenTransition = null;
  delete identityOnlyWithoutLedger.legalityEvidence.runtimeDecisionBinding;
  let partialResolverCalls = 0;
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: { combatants: roster },
    actorId: 'token-ledger-owner',
    legalActions: [identityOnlyWithoutLedger],
    actionResolvers: {
      Heal(args) {
        partialResolverCalls += 1;
        return noMutationResolver(args);
      }
    },
    luckSamples: 0
  }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
    && error.field === 'decisionSourceBinding'
    && error.reason === 'partial_current_viewer_binding',
  'a null-ledger action retaining only the current-viewer identity must fail closed');
  assert.equal(partialResolverCalls, 0,
    'identity-only partial binding must be rejected before any deterministic policy resolver runs');
  assert.equal(roster[0].tokens, 10,
    'identity-only partial binding must leave the policy input roster unchanged');

  // Removing the complete own legalityEvidence envelope must not downgrade a
  // candidate that still carries a top-level current-viewer identity into an
  // ordinary simulator action. Both trusted consumers must reject the partial
  // pair before any resolver call or caller-owned roster mutation.
  const missingLegalityEvidence = structuredClone(supplied);
  delete missingLegalityEvidence.legalityEvidence;
  assert.ok(missingLegalityEvidence.currentViewerSkillDescriptor?.identity,
    'the top-level current-viewer identity remains present in this regression');

  const missingEvidenceNativeRoster = makeRoster();
  missingEvidenceNativeRoster[0].tokens = 9;
  const missingEvidenceNativeBefore = structuredClone(missingEvidenceNativeRoster);
  let missingEvidenceNativeResolverCalls = 0;
  assert.throws(() => transitionWith(args => {
    missingEvidenceNativeResolverCalls += 1;
    return noMutationResolver(args);
  })(missingEvidenceNativeRoster, missingLegalityEvidence, {
    rng: new RandomStream(735),
    eventKey: 'native-token-missing-legality-evidence'
  }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
    && error.field === 'decisionSourceBinding'
    && error.reason === 'partial_current_viewer_binding',
  'Native must reject a top-level current-viewer identity without the own legalityEvidence envelope');
  assert.equal(missingEvidenceNativeResolverCalls, 0,
    'Native must reject the missing legalityEvidence pair before resolver execution');
  assert.deepEqual(missingEvidenceNativeRoster, missingEvidenceNativeBefore,
    'Native must preserve the exact actor/roster after missing legalityEvidence');

  const missingEvidencePolicyRoster = makeRoster();
  missingEvidencePolicyRoster[0].tokens = 9;
  const missingEvidencePolicyBefore = structuredClone(missingEvidencePolicyRoster);
  let missingEvidencePolicyResolverCalls = 0;
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: { combatants: missingEvidencePolicyRoster },
    actorId: 'token-ledger-owner',
    legalActions: [missingLegalityEvidence],
    actionResolvers: {
      Heal(args) {
        missingEvidencePolicyResolverCalls += 1;
        return noMutationResolver(args);
      }
    },
    luckSamples: 0
  }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
    && error.field === 'decisionSourceBinding'
    && error.reason === 'partial_current_viewer_binding',
  'StrategicPolicy must reject a top-level current-viewer identity without the own legalityEvidence envelope');
  assert.equal(missingEvidencePolicyResolverCalls, 0,
    'StrategicPolicy must reject missing legalityEvidence before resolver execution');
  assert.deepEqual(missingEvidencePolicyRoster, missingEvidencePolicyBefore,
    'StrategicPolicy must preserve the exact actor/roster after missing legalityEvidence');

  const bindingOnlyWithoutLedger = structuredClone(supplied);
  bindingOnlyWithoutLedger.tokenTransition = null;
  delete bindingOnlyWithoutLedger.legalityEvidence.currentViewerSkillDescriptor.identity;
  let bindingOnlyResolverCalls = 0;
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: { combatants: roster },
    actorId: 'token-ledger-owner',
    legalActions: [bindingOnlyWithoutLedger],
    actionResolvers: {
      Heal(args) {
        bindingOnlyResolverCalls += 1;
        return noMutationResolver(args);
      }
    },
    luckSamples: 0
  }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
    && error.field === 'decisionSourceBinding'
    && error.reason === 'partial_current_viewer_binding',
  'a null-ledger action retaining only the Engine decision binding must fail closed');
  assert.equal(bindingOnlyResolverCalls, 0,
    'decision-binding-only partial provenance must be rejected before the deterministic policy resolver runs');
  assert.equal(roster[0].tokens, 10,
    'decision-binding-only partial provenance must leave the policy input roster unchanged');

  assert.equal(NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
    action: supplied,
    transition: {
      before: 9,
      cost: 5,
      afterCost: 4,
      gain: 0,
      max: 40,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  }), true, 'the exact decision key and full same-response cost descriptor validate for the R244 candidate');

  // Prepared transition readiness is compared only against the captured
  // own-data values. A Proxy may report canonical descriptors while lying
  // through [[Get]]; the validator must not invoke those getters or accept
  // their different before/cost/afterCost values.
  {
    let transitionGetCalls = 0;
    const plainPreparedTransition = NativeTokenTransitionContract.prepareNativeTokenTransition({
      transition: supplied.tokenTransition,
      skillName: 'Heal',
      canonicalCost: 5,
      suppliedSkillCost: 5,
      suppliedSkillCostDeclared: true,
      actorTokens: 9,
      actorTokensMaxPresent: true,
      actorTokensMaxValue: 40
    });
    const preparedWithLyingGets = new Proxy(plainPreparedTransition, {
      get(target, field, receiver) {
        if (field === 'before' || field === 'cost' || field === 'afterCost') {
          transitionGetCalls += 1;
          if (field === 'before') return 8;
          if (field === 'cost') return 6;
          return 3;
        }
        return Reflect.get(target, field, receiver);
      }
    });
    assert.equal(NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
      action: structuredClone(supplied),
      transition: preparedWithLyingGets
    }), true,
    'the prepared own-data snapshot, not Proxy [[Get]] results, controls readiness balance comparison');
    assert.equal(transitionGetCalls, 0,
      'prepared before/cost/afterCost are read from the captured descriptor snapshot without invoking [[Get]]');
  }

  // The sourceFieldsPresent array is caller-controlled descriptor data. Its
  // length reflection can replace the page's global String constructor before
  // the validator converts numeric index keys. The contract must use its
  // module-captured constructor and never invoke that replacement.
  {
    const poisonedAction = structuredClone(supplied);
    const metadata = poisonedAction.currentViewerSkillDescriptor.descriptor.descriptorMetadata;
    const originalStringDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'String');
    const nativeDefineProperty = Object.defineProperty;
    const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
    let globalStringReplaced = false;
    let replacementStringCalls = 0;
    const sourceFields = metadata.sourceFieldsPresent;
    metadata.sourceFieldsPresent = new Proxy(sourceFields, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length' && !globalStringReplaced) {
          globalStringReplaced = true;
          nativeDefineProperty(globalThis, 'String', {
            configurable: originalStringDescriptor.configurable,
            enumerable: originalStringDescriptor.enumerable,
            writable: originalStringDescriptor.writable,
            value() {
              replacementStringCalls += 1;
              throw new Error('ambient String replacement must not run during token descriptor validation');
            }
          });
        }
        return nativeGetOwnPropertyDescriptor(target, key);
      }
    });
    const prepared = NativeTokenTransitionContract.prepareNativeTokenTransition({
      transition: poisonedAction.tokenTransition,
      skillName: 'Heal',
      canonicalCost: 5,
      suppliedSkillCost: 5,
      suppliedSkillCostDeclared: true,
      actorTokens: 9,
      actorTokensMaxPresent: true,
      actorTokensMaxValue: 40
    });
    let validationResult = null;
    let validationFailure = null;
    try {
      validationResult = NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
        action: poisonedAction,
        transition: prepared
      });
    } catch (error) {
      validationFailure = error;
    } finally {
      nativeDefineProperty(globalThis, 'String', originalStringDescriptor);
    }
    assert.equal(globalStringReplaced, true,
      'the source-field array length reflection must replace global String before indexed traversal');
    assert.equal(validationFailure, null,
      'descriptor validation must use its captured String constructor after the Proxy callback');
    assert.equal(validationResult, true);
    assert.equal(replacementStringCalls, 0,
      'no token read-set key conversion may invoke the replacement String constructor');
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'String'), originalStringDescriptor,
      'restore the exact original global String descriptor after the regression');
  }

  // Exercise the shared Native validator directly. The public Native transition
  // path snapshots the candidate graph before it calls this validator, so a
  // caller Proxy on the original action cannot reach the final read-set sweep
  // through transitionWith(). Keep end-to-end transition tests separate below.
  function makeDescriptorReadSetDriftCandidate({ mutateIdentity, mutateCost }) {
    const candidate = structuredClone(supplied);
    const before = structuredClone(candidate);
    const originalBinding = candidate.currentViewerSkillDescriptor;
    const metadata = originalBinding.descriptor.descriptorMetadata;
    const sourceFields = metadata.sourceFieldsPresent;
    const evidenceIdentity = candidate.legalityEvidence.currentViewerSkillDescriptor.identity;
    const topLevelIdentity = originalBinding.identity;
    const rawDescriptor = metadata.rawDescriptor;
    const originalMatchId = evidenceIdentity.matchId;
    const originalTopLevelMatchId = topLevelIdentity.matchId;
    const originalRawCost = rawDescriptor.cost;
    const originalPushDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'push');
    let pushPoisoned = false;
    let identityMutationTriggered = false;
    let costMutationTriggered = false;
    let sourceFieldsIndexZeroReads = 0;

    metadata.sourceFieldsPresent = new Proxy(sourceFields, {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') {
          sourceFieldsIndexZeroReads += 1;
          // The first index-0 read is the own-string-array snapshot. The
          // second is its first confirmation sweep, after canonical raw,
          // action-skill and ledger costs have all been compared.
          if (sourceFieldsIndexZeroReads === 2) {
            if (mutateIdentity) {
              identityMutationTriggered = true;
              evidenceIdentity.matchId = '82502';
              topLevelIdentity.matchId = '82502';
            }
            if (mutateCost) {
              costMutationTriggered = true;
              rawDescriptor.cost = 6;
            }
          }
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    candidate.currentViewerSkillDescriptor = new Proxy(originalBinding, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'identity' && !pushPoisoned) {
          pushPoisoned = true;
          Object.defineProperty(Array.prototype, 'push', {
            ...originalPushDescriptor,
            value() { return this.length; }
          });
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });

    return {
      candidate,
      before,
      originalPushDescriptor,
      wasPushPoisoned: () => pushPoisoned,
      wasIdentityMutationTriggered: () => identityMutationTriggered,
      wasCostMutationTriggered: () => costMutationTriggered,
      sourceFieldsIndexZeroReads: () => sourceFieldsIndexZeroReads,
      restore() {
        Object.defineProperty(Array.prototype, 'push', originalPushDescriptor);
        metadata.sourceFieldsPresent = sourceFields;
        evidenceIdentity.matchId = originalMatchId;
        topLevelIdentity.matchId = originalTopLevelMatchId;
        rawDescriptor.cost = originalRawCost;
        candidate.currentViewerSkillDescriptor = originalBinding;
      }
    };
  }

  function runDescriptorReadSetDriftCase({ mutateIdentity, mutateCost, expectedField, expectedReason }) {
    const setup = makeDescriptorReadSetDriftCandidate({ mutateIdentity, mutateCost });
    let failure = null;
    try {
      const candidate = setup.candidate;
      const transition = NativeTokenTransitionContract.prepareNativeTokenTransition({
        transition: candidate.tokenTransition,
        skillName: candidate.skill.name,
        canonicalCost: candidate.skill.cost,
        suppliedSkillCost: candidate.skill.cost,
        suppliedSkillCostDeclared: true,
        actorTokens: 9,
        actorTokensMaxPresent: true,
        actorTokensMaxValue: 40
      });
      NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
        action: candidate,
        transition
      });
    } catch (error) {
      failure = error;
    } finally {
      setup.restore();
    }

    assert.equal(setup.wasPushPoisoned(), true,
      'the descriptor Proxy must poison ambient Array.prototype.push before read-set publication');
    if (mutateIdentity) {
      assert.equal(setup.wasIdentityMutationTriggered(), true,
        'identity mutation must occur on the second own index descriptor inspection');
    }
    if (mutateCost) {
      assert.equal(setup.wasCostMutationTriggered(), true,
        'raw cost must change on the second own index descriptor inspection during confirmation');
    }
    assert.ok(setup.sourceFieldsIndexZeroReads() >= 2,
      'the index-0 descriptor must be inspected once during capture and again during confirmation');
    assert.ok(failure, 'descriptor read-set drift must reject before Native settlement proceeds');
    assert.equal(failure.code, 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH');
    assert.equal(failure.field, expectedField);
    assert.equal(failure.reason, expectedReason);
    assert.deepEqual(setup.candidate, setup.before,
      'restore the exact caller-owned candidate graph after the adversarial callback');
    assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'push'),
      setup.originalPushDescriptor,
      'restore the exact Array.prototype.push descriptor after the adversarial callback');
  }

  runDescriptorReadSetDriftCase({
    mutateIdentity: true,
    mutateCost: false,
    expectedField: 'action.currentViewerSkillDescriptor.identity.matchId',
    expectedReason: 'source_changed_during_snapshot'
  });
  runDescriptorReadSetDriftCase({
    mutateIdentity: false,
    mutateCost: true,
    expectedField: 'currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor.cost',
    expectedReason: 'source_changed_during_snapshot'
  });

  // A candidate can be admitted by the current-viewer provider and then have
  // its detached descriptor graph changed before Engine execution. Recheck
  // the exact source cost at both maintained consumers, before resolver work
  // or any caller-owned mutation.
  for (const testCase of [
    {
      label: 'source cost changed after candidate admission',
      reason: 'canonical_skill_cost_mismatch',
      mutate(candidate) {
        candidate.currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor.cost = 6;
      }
    },
    {
      label: 'full descriptor identity removed after candidate admission',
      reason: 'missing_own_data',
      mutate(candidate) {
        delete candidate.currentViewerSkillDescriptor.identity;
      },
      field: 'currentViewerSkillDescriptor.identity'
    },
    {
      label: 'source cost removed after candidate admission',
      reason: 'missing_own_data',
      mutate(candidate) {
        delete candidate.currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor.cost;
      },
      field: 'currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor.cost'
    },
    {
      label: 'source cost changed to null after candidate admission',
      reason: 'not_nonnegative_safe_integer',
      mutate(candidate) {
        candidate.currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor.cost = null;
      },
      field: 'currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor.cost'
    },
    {
      label: 'source cost changed to false after candidate admission',
      reason: 'not_nonnegative_safe_integer',
      mutate(candidate) {
        candidate.currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor.cost = false;
      },
      field: 'currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor.cost'
    }
  ]) {
    const alteredCandidate = structuredClone(supplied);
    testCase.mutate(alteredCandidate);
    const nativeRoster = makeRoster();
    nativeRoster[0].tokens = 9;
    const nativeBefore = structuredClone(nativeRoster);
    let nativeResolverCalls = 0;
    assert.throws(() => transitionWith(args => {
      nativeResolverCalls += 1;
      return noMutationResolver(args);
    })(nativeRoster, alteredCandidate, {
      rng: new RandomStream(733), eventKey: 'native-r244-descriptor-cost-' + testCase.label
    }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === (testCase.field
        || 'currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor.cost')
      && error.reason === testCase.reason,
    testCase.label + ': Native execution must reject changed source cost before the resolver');
    assert.equal(nativeResolverCalls, 0,
      testCase.label + ': Native must not resolve an action after descriptor-cost drift');
    assert.deepEqual(nativeRoster, nativeBefore,
      testCase.label + ': Native must preserve the exact pre-state after descriptor-cost drift');

    const policyRoster = makeRoster();
    policyRoster[0].tokens = 9;
    const policyBefore = structuredClone(policyRoster);
    let policyResolverCalls = 0;
    assert.throws(() => StrategicPolicy.chooseStrategicMove({
      state: { combatants: policyRoster },
      actorId: 'token-ledger-owner',
      legalActions: [alteredCandidate],
      actionResolvers: {
        Heal(args) {
          policyResolverCalls += 1;
          return noMutationResolver(args);
        }
      },
      luckSamples: 0
    }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === (testCase.field
        || 'currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor.cost')
      && error.reason === testCase.reason,
    testCase.label + ': StrategicPolicy must reject changed source cost before scoring');
    assert.equal(policyResolverCalls, 0,
      testCase.label + ': StrategicPolicy must not score a descriptor-cost-drifted action');
    assert.deepEqual(policyRoster, policyBefore,
      testCase.label + ': StrategicPolicy must preserve its exact input roster on rejection');
  }

  // A zero-token-cost skill is valid data, not a missing-value sentinel.
  // Exercise the exact same boundary with Slash to preserve the zero case.
  {
    const zeroCostAction = structuredClone(supplied);
    zeroCostAction.skill = skillRules.getSkill('Slash');
    zeroCostAction.tokenTransition = {
      cost: 0, gain: 0, max: 40, costPhase: 'before_action',
      gainPhase: 'after_action', gainOnlyIfActorAlive: true
    };
    zeroCostAction.currentViewerSkillDescriptor.descriptor.id = 'token-readiness-slash';
    zeroCostAction.currentViewerSkillDescriptor.descriptor.name = 'Slash';
    zeroCostAction.currentViewerSkillDescriptor.descriptor.targetType = 'enemy';
    zeroCostAction.currentViewerSkillDescriptor.descriptor.tokenCost = 0;
    zeroCostAction.currentViewerSkillDescriptor.descriptor.descriptorMetadata.sourceFieldsPresent =
      ['cost', 'id', 'name', 'target'];
    zeroCostAction.currentViewerSkillDescriptor.descriptor.descriptorMetadata.rawDescriptor = {
      id: 'token-readiness-slash', name: 'Slash', target: 'enemy', cost: 0
    };
    zeroCostAction.legalityEvidence.currentViewerSkillDescriptor.descriptorSchema = 'legacy';
    zeroCostAction.legalityEvidence.currentViewerSkillDescriptor.sourceFieldsPresent =
      ['cost', 'id', 'name', 'target'];
    zeroCostAction.legalityEvidence.tokenCost.readiness.requiredTokens = 0;
    zeroCostAction.legalityEvidence.tokenCost.readiness.remainingAfterCost = 9;
    const zeroCostPrepared = NativeTokenTransitionContract.prepareNativeTokenTransition({
      transition: zeroCostAction.tokenTransition,
      skillName: 'Slash',
      canonicalCost: 0,
      suppliedSkillCost: 0,
      suppliedSkillCostDeclared: true,
      actorTokens: 9,
      actorTokensMaxPresent: true,
      actorTokensMaxValue: 40
    });
    assert.equal(NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
      action: zeroCostAction,
      transition: zeroCostPrepared
    }), true, 'an exact source-backed zero cost must remain admissible');
  }

  // The source descriptor is read once for the normalized settlement and
  // again for the current-viewer check. Those views must be identical: a
  // Proxy cannot swap a simulator-only gain, phase, or survival rule for the
  // narrower R244 baseline between the two checks.
  for (const testCase of [
    { field: 'cost', prepared: 5, source: 6 },
    { field: 'gain', prepared: 1, source: 0 },
    { field: 'max', prepared: 40, source: 39 },
    { field: 'costPhase', prepared: 'after_action', source: 'before_action' },
    { field: 'gainOnlyIfActorAlive', prepared: false, source: true }
  ]) {
    let descriptorReads = 0;
    const rawLedger = { ...supplied.tokenTransition, [testCase.field]: testCase.prepared };
    const unstableLedger = new Proxy(rawLedger, {
      getOwnPropertyDescriptor(target, key) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        if (key === testCase.field && descriptor) {
          descriptorReads += 1;
          return {
            ...descriptor,
            value: descriptorReads === 1 ? testCase.prepared : testCase.source
          };
        }
        return descriptor;
      }
    });
    const unstableAction = structuredClone(supplied);
    unstableAction.tokenTransition = unstableLedger;
    const prepared = NativeTokenTransitionContract.prepareNativeTokenTransition({
      transition: unstableLedger,
      skillName: 'Heal',
      canonicalCost: 5,
      suppliedSkillCost: 5,
      suppliedSkillCostDeclared: true,
      actorTokens: 9,
      actorTokensMaxPresent: true,
      actorTokensMaxValue: 40
    });
    assert.equal(prepared[testCase.field], testCase.prepared,
      testCase.field + ': the first own-data view is the transition that would settle');
    assert.throws(() => NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
      action: unstableAction,
      transition: prepared
    }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === 'tokenTransition.' + testCase.field
      && error.reason === 'prepared_transition_mismatch',
    testCase.field + ': a later source view must not authorize a different settlement');
    assert.ok(descriptorReads >= 2,
      testCase.field + ': the test must exercise initial capture and later descriptor revalidation');
  }

  // A later source descriptor can mutate an earlier field during readiness,
  // after the prepared transition and source cost were both captured. The
  // final descriptor confirmation must reject the late cost publication.
  {
    const rawLedger = { ...supplied.tokenTransition };
    const prepared = NativeTokenTransitionContract.prepareNativeTokenTransition({
      transition: rawLedger,
      skillName: 'Heal',
      canonicalCost: 5,
      suppliedSkillCost: 5,
      suppliedSkillCostDeclared: true,
      actorTokens: 9,
      actorTokensMaxPresent: true,
      actorTokensMaxValue: 40
    });
    assert.equal(prepared.cost, 5,
      'preparation must retain the first valid source cost before readiness rechecks it');
    let gainDescriptorReads = 0;
    const crossFieldLedger = new Proxy(rawLedger, {
      getOwnPropertyDescriptor(target, field) {
        if (field === 'gain') {
          gainDescriptorReads += 1;
          if (gainDescriptorReads === 2) {
            const currentCost = Reflect.getOwnPropertyDescriptor(target, 'cost');
            Reflect.defineProperty(target, 'cost', { ...currentCost, value: 6 });
          }
        }
        return Reflect.getOwnPropertyDescriptor(target, field);
      }
    });
    const crossFieldAction = structuredClone(supplied);
    crossFieldAction.tokenTransition = crossFieldLedger;
    assert.throws(() => NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
      action: crossFieldAction,
      transition: prepared
    }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === 'action.tokenTransition.cost'
      && error.reason === 'source_changed_during_snapshot',
    'the final source-ledger confirmation rejects a cross-field cost mutation');
    assert.equal(gainDescriptorReads >= 2, true,
      'the second gain descriptor inspection must occur during final read-set confirmation');
    assert.equal(rawLedger.cost, 6,
      'the adversarial callback must publish the changed own-data cost');
    // Native also validates its original source record before resolver dispatch.
    // The decision receipt and working actor must agree at nine tokens so the
    // cross-field mutation, not a stale-balance preflight, is the first failure.
    {
      const nativeRoster = makeRoster();
      nativeRoster[0].tokens = 9;
      const beforeNative = structuredClone(nativeRoster);
      const nativeAction = structuredClone(supplied);
      const nativeLedger = { ...supplied.tokenTransition };
      let nativeGainReads = 0;
      nativeAction.tokenTransition = new Proxy(nativeLedger, {
        getOwnPropertyDescriptor(target, field) {
          if (field === 'gain') {
            nativeGainReads += 1;
            if (nativeGainReads === 2) {
              const costDescriptor = Reflect.getOwnPropertyDescriptor(target, 'cost');
              Reflect.defineProperty(target, 'cost', { ...costDescriptor, value: 6 });
            }
          }
          return Reflect.getOwnPropertyDescriptor(target, field);
        }
      });
      let nativeResolverCalls = 0;
      assert.throws(() => transitionWith(args => {
        nativeResolverCalls += 1;
        return noMutationResolver(args);
      })(nativeRoster, nativeAction, {
        rng: new RandomStream(732),
        eventKey: 'native-token-cross-field-readiness-drift'
      }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
        && error.field === 'tokenTransition.cost'
        && error.reason === 'prepared_transition_mismatch',
      'Native must reject a source/prepared cost mismatch before resolver execution');
      assert.equal(nativeGainReads >= 2, true,
        'Native must reach the cross-field mutation on the readiness read set');
      assert.equal(nativeResolverCalls, 0,
        'Native must reject cross-field token drift before resolver execution');
      assert.equal(nativeRoster[0].tokens, 9,
        'Native must preserve the receipt-matched nine-token actor balance on rejection');
      assert.deepEqual(nativeRoster, beforeNative,
        'Native readiness rejection must leave all caller-owned participants unchanged');
    }

    const policyRoster = makeRoster();
    let resolverCalls = 0;
    let resolverObservedTokens = null;
    let resolverObservedCost = null;
    const policyAction = structuredClone(supplied);
    // This StrategicPolicy control uses the fixture's native 10-token root;
    // keep its independent decision receipt internally consistent.
    policyAction.legalityEvidence.tokenCost.readiness.currentTokens = 10;
    policyAction.legalityEvidence.tokenCost.readiness.remainingAfterCost = 5;
    policyAction.tokenTransition = { ...supplied.tokenTransition };
    const policyResult = StrategicPolicy.chooseStrategicMove({
      state: { combatants: policyRoster },
      actorId: 'token-ledger-owner',
      legalActions: [policyAction],
      actionResolvers: {
        Heal(args) {
          resolverCalls += 1;
          resolverObservedTokens = args.state.find(unit => unit.id === 'token-ledger-owner').tokens;
          resolverObservedCost = args.action.tokenTransition.cost;
          // The resolver only receives a detached action copy. A mutation to
          // that copy after readiness cannot change the frozen prepared ledger
          // or the already-computed five-token debit in its execution roster.
          args.action.tokenTransition.cost = 6;
          return noMutationResolver(args);
        }
      },
      luckSamples: 0
    });
    assert.ok(policyResult,
      'StrategicPolicy must accept a coherent R244 candidate and complete its deterministic simulation');
    assert.equal(resolverCalls > 0, true,
      'the valid candidate reaches the registered resolver');
    assert.equal(resolverObservedCost, 5,
      'the resolver sees the original detached action cost');
    assert.equal(resolverObservedTokens, 5,
      'the execution roster applies the prepared five-token debit before resolver execution');
    assert.equal(policyRoster[0].tokens, 10,
      'StrategicPolicy simulation must not mutate the caller-owned decision roster');
    assert.equal(policyAction.tokenTransition.cost, 5,
      'a resolver mutation to its detached action copy must not rewrite the candidate ledger');
  }

  // StrategicPolicy must settle from the detached own-descriptor snapshot.
  // A hostile [[Get]] trap that reports another cost must never be consulted
  // after the source ledger is captured and readiness has passed.
  {
    const policyRoster = makeRoster();
    policyRoster[0].tokens = 9;
    const rawLedger = { ...supplied.tokenTransition };
    let costGetCalls = 0;
    const getterChangingLedger = new Proxy(rawLedger, {
      get(target, key, receiver) {
        if (key === 'cost') {
          costGetCalls += 1;
          return 6;
        }
        return Reflect.get(target, key, receiver);
      }
    });
    const getterAction = structuredClone(supplied);
    getterAction.tokenTransition = getterChangingLedger;
    let resolverCalls = 0;
    const result = StrategicPolicy.chooseStrategicMove({
      state: { combatants: policyRoster },
      actorId: 'token-ledger-owner',
      legalActions: [getterAction],
      actionResolvers: {
        Heal(args) {
          resolverCalls += 1;
          assert.equal(args.actor.tokens, 4,
            'the resolver must receive the actor after the snapshotted five-token debit');
          return noMutationResolver(args);
        }
      },
      luckSamples: 0
    });
    assert.equal(costGetCalls, 0,
      'StrategicPolicy must not read tokenTransition.cost through the caller Proxy');
    assert.equal(resolverCalls, 1,
      'a coherent detached transition must reach the maintained policy resolver once');
    assert.equal(result.chosenAction?.skill, 'Heal',
      'the detached canonical transition remains a ranked supported action');
    assert.equal(policyRoster[0].tokens, 9,
      'policy previews settle on a detached roster and leave the caller roster unchanged');
  }

  // The prepared transition is also required to be a stable own-data record;
  // a caller Proxy cannot change an earlier prepared field while a later field
  // is being revalidated.
  {
    const rawPrepared = {
      before: 9,
      cost: 5,
      afterCost: 4,
      ...supplied.tokenTransition
    };
    let gainDescriptorReads = 0;
    const unstablePrepared = new Proxy(rawPrepared, {
      getOwnPropertyDescriptor(target, field) {
        if (field === 'gain') {
          gainDescriptorReads += 1;
          if (gainDescriptorReads === 2) {
            const currentCost = Reflect.getOwnPropertyDescriptor(target, 'cost');
            Reflect.defineProperty(target, 'cost', { ...currentCost, value: 6 });
          }
        }
        return Reflect.getOwnPropertyDescriptor(target, field);
      }
    });
    assert.throws(() => NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
      action: structuredClone(supplied),
      transition: unstablePrepared
    }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === 'transition.cost'
      && error.reason === 'source_changed_during_snapshot',
    'a later prepared-field descriptor cannot mutate an already-captured prepared cost');
    assert.equal(gainDescriptorReads >= 2, true,
      'the prepared-transition drift must be exercised during final read-set revalidation');
  }


  // A callback on the last field of the reverse confirmation sweep must not
  // be able to mutate a field that was already checked in that same sweep.
  // The next alternating sweep must observe the drift before readiness passes.
  {
    const rawLedger = { ...supplied.tokenTransition };
    // Preparation must consume the plain source record. Otherwise a Proxy
    // callback could fire in the preparation path and produce the earlier
    // prepared_transition_mismatch diagnostic rather than testing readiness.
    const prepared = NativeTokenTransitionContract.prepareNativeTokenTransition({
      transition: rawLedger,
      skillName: 'Heal',
      canonicalCost: 5,
      suppliedSkillCost: 5,
      suppliedSkillCostDeclared: true,
      actorTokens: 9,
      actorTokensMaxPresent: true,
      actorTokensMaxValue: 40
    });
    assert.equal(prepared.gainOnlyIfActorAlive, true,
      'the prepared ledger snapshots the original alive gate');
    let costDescriptorReads = 0;
    const driftingLedger = new Proxy(rawLedger, {
      getOwnPropertyDescriptor(target, field) {
        if (field === 'cost') {
          costDescriptorReads += 1;
          // The inner source-validator and outer source-read-set captures
          // read cost first and second. The third cost read belongs to final
          // descriptor confirmation, after source/prepared equality passed.
          if (costDescriptorReads === 3) {
            const aliveGate = Reflect.getOwnPropertyDescriptor(target, 'gainOnlyIfActorAlive');
            Reflect.defineProperty(target, 'gainOnlyIfActorAlive', {
              ...aliveGate,
              value: false
            });
          }
        }
        return Reflect.getOwnPropertyDescriptor(target, field);
      }
    });
    const action = structuredClone(supplied);
    action.tokenTransition = driftingLedger;
    assert.throws(() => NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
      action,
      transition: prepared
    }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === 'action.tokenTransition.gainOnlyIfActorAlive'
      && error.reason === 'source_changed_during_snapshot',
    'a final reverse-sweep callback cannot mutate the already-confirmed source alive gate');
    assert.ok(costDescriptorReads >= 3,
      'the cost callback must fire after preparation and both readiness snapshots');
    assert.equal(rawLedger.gainOnlyIfActorAlive, false,
      'the callback must publish the changed source own-data alive gate');
  }


  // Apply the same bidirectional confirmation to the supplied prepared record.
  // A caller cannot mutate a field already checked in reverse order and still
  // have a different prepared transition accepted.
  {
    const rawPrepared = {
      before: 9,
      cost: 5,
      afterCost: 4,
      ...supplied.tokenTransition
    };
    let costDescriptorReads = 0;
    const driftingPrepared = new Proxy(rawPrepared, {
      getOwnPropertyDescriptor(target, field) {
        if (field === 'cost') {
          costDescriptorReads += 1;
          // Descriptor-cost binding reads first and the initial prepared
          // snapshot reads second; the third cost read is the final descriptor
          // in the reverse confirmation sweep.
          if (costDescriptorReads === 3) {
            const aliveGate = Reflect.getOwnPropertyDescriptor(target, 'gainOnlyIfActorAlive');
            Reflect.defineProperty(target, 'gainOnlyIfActorAlive', {
              ...aliveGate,
              value: false
            });
          }
        }
        return Reflect.getOwnPropertyDescriptor(target, field);
      }
    });
    assert.throws(() => NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
      action: structuredClone(supplied),
      transition: driftingPrepared
    }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
      && error.field === 'transition.gainOnlyIfActorAlive'
      && error.reason === 'source_changed_during_snapshot',
    'a final reverse-sweep callback cannot mutate the already-confirmed prepared alive gate');
    assert.ok(costDescriptorReads >= 3,
      'the prepared-record final confirmation must inspect the cost descriptor after both snapshots');
    assert.equal(rawPrepared.gainOnlyIfActorAlive, false,
      'the adversarial callback must publish the changed prepared own-data gate');
  }

  const reboundActorAction = structuredClone(supplied);
  reboundActorAction.actorId = 'token-ledger-target';
  assert.throws(() => NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({
    action: reboundActorAction,
    transition: { before: 9, cost: 5, afterCost: 4 }
  }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
    && error.field === 'runtimeDecisionBinding.decisionKey'
    && error.reason === 'actor_identity_mismatch',
  'a decision-time R244 receipt cannot be rebound to another Engine-local actor');

  const reboundNativeRoster = makeRoster();
  let reboundNativeResolverCalls = 0;
  assert.throws(() => transitionWith(args => {
    reboundNativeResolverCalls += 1;
    return noMutationResolver(args);
  })(reboundNativeRoster, reboundActorAction, {
    rng: new RandomStream(731), eventKey: 'native-token-actor-rebinding'
  }), error => error?.code === 'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH'
    && error.field === 'runtimeDecisionBinding.decisionKey'
    && error.reason === 'actor_identity_mismatch',
  'NativeTransition must reject a current-viewer receipt moved onto another actor');
  assert.equal(reboundNativeResolverCalls, 0,
    'actor-rebound readiness must fail before the Native action resolver runs');
  assert.equal(reboundNativeRoster[1].tokens, 20,
    'actor-rebound readiness must not mutate the other actor token ledger');
}

// The current-viewer candidate producer and Native Engine share this exact
 // detached ledger contract. The helper reports affordability without choosing
 // whether the caller excludes a candidate or rejects an attempted execution.
{
  const ledger = {
    cost: 5,
    gain: 0,
    max: 40,
    costPhase: 'before_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  };
  const prepared = NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: ledger,
    skillName: 'Heal',
    canonicalCost: 5,
    suppliedSkillCost: 5,
    suppliedSkillCostDeclared: true,
    actorId: 'shared-contract-actor',
    actorTokens: 10,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: 40
  });
  assert.equal(prepared.schema, NativeTokenTransitionContract.SCHEMA);
  assert.equal(prepared.affordable, true);
  assert.equal(prepared.status, 'affordable');
  assert.equal(prepared.before, 10);
  assert.equal(prepared.afterCost, 5);
  assert.deepEqual(Object.keys(prepared.tokenTransition), NATIVE_TOKEN_TRANSITION_FIELDS_FOR_TEST);
  assert.equal(Object.isFrozen(prepared), true);
  assert.equal(Object.isFrozen(prepared.tokenTransition), true);
  assert.deepEqual(ledger, {
    cost: 5,
    gain: 0,
    max: 40,
    costPhase: 'before_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  }, 'shared contract normalization must not mutate its input ledger');

  const unaffordable = NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: ledger,
    skillName: 'Heal',
    canonicalCost: 5,
    suppliedSkillCost: 5,
    suppliedSkillCostDeclared: true,
    actorId: 'shared-contract-actor',
    actorTokens: 4,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: 40
  });
  assert.equal(unaffordable.affordable, false);
  assert.equal(unaffordable.status, 'unaffordable');
  assert.equal(unaffordable.afterCost, null,
    'an unaffordable action must not expose a negative or settled post-cost balance');

  assert.throws(() => NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: { ...ledger, cost: 4 },
    skillName: 'Heal',
    canonicalCost: 5,
    suppliedSkillCost: 5,
    suppliedSkillCostDeclared: true,
    actorTokens: 10,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: 40
  }), error => error?.code === 'STRATEGY_SKILL_COST_MISMATCH'
    && error.expectedCost === 5 && error.actualCost === 4,
  'shared candidate and Engine validation must bind the ledger to the canonical skill-book cost');

  assert.throws(() => NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: { ...ledger, cost: 0.5 },
    skillName: 'Power Slash',
    canonicalCost: 5,
    suppliedSkillCost: 5,
    suppliedSkillCostDeclared: true,
    tokenTransitionErrorLabel: 'Power Slash tokenTransition',
    actorTokens: 10,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: 40
  }), error => error instanceof TypeError
    && error.message === 'Power Slash tokenTransition.cost must be a nonnegative safe integer',
  'the shared validator must preserve a catalog consumer-specific malformed-cost diagnostic');

  assert.throws(() => NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: ledger,
    skillName: 'Heal',
    canonicalCost: 5,
    suppliedSkillCost: 5,
    suppliedSkillCostDeclared: true,
    actorTokens: 10,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: 39
  }), error => error?.code === 'STRATEGY_TOKEN_MAX_MISMATCH'
    && error.expected === 40 && error.actual === 39,
  'the shared contract must reject a contradictory actor token maximum');

  const custom = NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: { ...ledger, cost: 3 },
    skillName: 'Registered Custom Token Action',
    canonicalCost: undefined,
    suppliedSkillCost: 3,
    suppliedSkillCostDeclared: true,
    allowCustomResolver: true,
    actorTokens: 10,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: 40
  });
  assert.equal(custom.affordable, true);
  assert.equal(custom.cost, 3);
  assert.equal(custom.afterCost, 7,
    'a registered custom resolver still requires a separately explicit matching cost');

  assert.throws(() => NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: { ...ledger, cost: 3 },
    skillName: 'Registered Custom Token Action',
    canonicalCost: undefined,
    suppliedSkillCost: 3,
    suppliedSkillCostDeclared: false,
    allowCustomResolver: true,
    actorTokens: 10,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: 40
  }), error => error?.code === 'STRATEGY_CUSTOM_SKILL_COST_INVALID',
  'a registered custom resolver cannot self-price without an own declared cost');

  let getterCalls = 0;
  const accessorLedger = { ...ledger };
  Object.defineProperty(accessorLedger, 'gain', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return 0; }
  });
  assert.throws(() => NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition: accessorLedger,
    skillName: 'Heal',
    canonicalCost: 5,
    suppliedSkillCost: 5,
    suppliedSkillCostDeclared: true,
    actorTokens: 10,
    actorTokensMaxPresent: true,
    actorTokensMaxValue: 40
  }), /tokenTransition.gain must be an own enumerable data property/);
  assert.equal(getterCalls, 0,
    'the shared contract must reject accessors from descriptors without invoking them');
}


// NativeTransition is an independent settlement boundary, not a trust pass
// for the candidate catalog. Reject a forged action cost and a forged ledger
// cost against skill_book.json before any action resolver or token write.
{
  const cases = [
    {
      skillCost: 1, ledgerCost: 1,
      code: 'STRATEGY_SKILL_COST_RULE_MISMATCH',
      actualCost: 1,
      label: 'understated action skill and ledger'
    },
    {
      skillCost: 5, ledgerCost: 1,
      code: 'STRATEGY_SKILL_COST_MISMATCH',
      actualCost: 1,
      label: 'understated tokenTransition ledger'
    },
    {
      skillCost: 5, ledgerCost: 6,
      code: 'STRATEGY_SKILL_COST_MISMATCH',
      actualCost: 6,
      label: 'overstated tokenTransition ledger'
    },
    {
      skillCost: undefined, ledgerCost: 4,
      code: 'STRATEGY_SKILL_COST_MISMATCH',
      actualCost: 4,
      label: 'omitted action skill cost cannot excuse a forged ledger'
    }
  ];
  for (let index = 0; index < cases.length; index += 1) {
    const testCase = cases[index];
    const roster = makeRoster();
    const before = structuredClone(roster);
    const forgedAction = action();
    forgedAction.skill = { ...forgedAction.skill, cost: testCase.skillCost };
    forgedAction.tokenTransition.cost = testCase.ledgerCost;
    let resolverCalls = 0;
    const resolver = ({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    };
    assert.throws(() => transitionWith(resolver)(roster, forgedAction, {
      rng: new RandomStream(766 + index),
      eventKey: 'native-token-canonical-cost-' + index
    }), error => error?.code === testCase.code
      && error.expectedCost === 5
      && error.actualCost === testCase.actualCost,
    testCase.label + ' must reject against the maintained canonical skill cost');
    assert.equal(resolverCalls, 0,
      testCase.label + ' must fail before the action resolver observes the roster');
    assert.deepEqual(roster, before,
      testCase.label + ' must leave the caller-owned transaction root unchanged');
  }
}

// A registered non-catalog resolver may define mechanics, but it cannot
// define an unpriced action or disagree with the independent token ledger.
// Missing/undefined, negative and fractional action costs are rejected before
// resolver execution; a safe-integer cost must also equal the ledger cost.
{
  const skillName = 'Aegis Snapshot Method Probe';
  const cases = [
    {
      label: 'omitted own skill.cost',
      costPresent: false,
      skillCost: undefined,
      ledgerCost: 0,
      expectedCode: 'STRATEGY_CUSTOM_SKILL_COST_INVALID'
    },
    {
      label: 'own undefined skill.cost',
      costPresent: true,
      skillCost: undefined,
      ledgerCost: 0,
      expectedCode: 'STRATEGY_CUSTOM_SKILL_COST_INVALID'
    },
    {
      label: 'negative skill.cost',
      costPresent: true,
      skillCost: -1,
      ledgerCost: 0,
      expectedCode: 'STRATEGY_CUSTOM_SKILL_COST_INVALID'
    },
    {
      label: 'fractional skill.cost',
      costPresent: true,
      skillCost: 1.5,
      ledgerCost: 1,
      expectedCode: 'STRATEGY_CUSTOM_SKILL_COST_INVALID'
    },
    {
      label: 'skill.cost differs from token ledger',
      costPresent: true,
      skillCost: 2,
      ledgerCost: 1,
      expectedCode: 'STRATEGY_CUSTOM_SKILL_COST_MISMATCH'
    }
  ];

  for (let index = 0; index < cases.length; index += 1) {
    const testCase = cases[index];
    const roster = makeRoster();
    const before = structuredClone(roster);
    const supplied = action();
    supplied.skill = { name: skillName, kind: 'support' };
    if (testCase.costPresent) supplied.skill.cost = testCase.skillCost;
    supplied.tokenTransition.cost = testCase.ledgerCost;
    supplied.tokenTransition.gain = 0;
    let resolverCalls = 0;
    const resolver = ({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    };
    const transition = NativeTransition.createNativeActionTransition({
      actionResolvers: { [skillName]: resolver }
    });
    assert.throws(() => transition(roster, supplied, {
      rng: new RandomStream(768 + index),
      eventKey: 'native-custom-token-cost-invalid-' + index
    }), error => error?.code === testCase.expectedCode
      && (testCase.expectedCode !== 'STRATEGY_CUSTOM_SKILL_COST_INVALID'
        || error.expectedCostShape === 'own_nonnegative_safe_integer'),
    testCase.label + ' must fail at the Native transaction boundary');
    assert.equal(resolverCalls, 0,
      testCase.label + ' must reject before the registered resolver executes');
    assert.deepEqual(roster, before,
      testCase.label + ' must leave the caller-owned token state unchanged');
  }

  const roster = makeRoster();
  const supplied = action();
  supplied.skill = { name: skillName, kind: 'support', cost: 3 };
  supplied.tokenTransition.cost = 3;
  supplied.tokenTransition.gain = 0;
  let resolverCalls = 0;
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  const transition = NativeTransition.createNativeActionTransition({
    actionResolvers: { [skillName]: resolver }
  });
  const result = transition(roster, supplied, {
    rng: new RandomStream(773),
    eventKey: 'native-custom-token-cost-matching'
  });
  assert.equal(resolverCalls, 1,
    'an own safe-integer custom skill cost matching the ledger may execute');
  assert.equal(result.afterState[0].tokens, 7,
    'the matching custom cost must settle exactly once');
  assert.equal(roster[0].tokens, 10,
    'successful custom settlement must not mutate the caller-owned roster');
}

// StrategicPolicy is a second consumer of the same canonical token rules.
// It must not turn an advertised/catalog action price into a caller-controlled
// free action, nor omit a positive-cost transition from the counterfactual.
{
  const healCost = skillRules.getSkill('Heal').cost;
  assert.ok(Number.isSafeInteger(healCost) && healCost > 0,
    'the policy parity probe requires a maintained positive-cost Heal rule');

  function chooseHeal(
    suppliedAction, resolverImplementation = null, suppliedRoster = null,
    stateEvaluator = null, captureBefore = true
  ) {
    let resolverCalls = 0;
    const implementation = resolverImplementation || (({ state }) => ({
      afterState: state.slice(), events: [], uncertainty: []
    }));
    const resolver = args => {
      resolverCalls += 1;
      return implementation(args);
    };
    const roster = suppliedRoster || makeRoster();
    const before = captureBefore ? structuredClone(roster) : null;
    let decision = null;
    let failure = null;
    try {
      decision = StrategicPolicy.chooseStrategicMove({
        state: { combatants: roster },
        actorId: 'token-ledger-owner',
        legalActions: [suppliedAction],
        actionResolvers: { Heal: resolver },
        ...(typeof stateEvaluator === 'function' ? { stateEvaluator } : {}),
        luckSamples: 0,
        nodeBudget: 16
      });
    } catch (error) {
      failure = error;
    }
    return { decision, failure, resolverCalls, roster, before };
  }

  const underpriced = action();
  underpriced.skill = { name: 'Heal', kind: 'heal', cost: 0 };
  underpriced.tokenTransition.cost = 0;
  const underpricedResult = chooseHeal(underpriced);
  assert.equal(underpricedResult.failure?.code, 'STRATEGY_SKILL_COST_RULE_MISMATCH',
    'the strategic simulator must not accept a zero-price override for canonical Heal');
  assert.equal(underpricedResult.failure?.expectedCost, healCost);
  assert.equal(underpricedResult.failure?.actualCost, 0);
  assert.equal(underpricedResult.resolverCalls, 0,
    'a forged canonical price must fail before the simulator invokes its resolver');
  assert.deepEqual(underpricedResult.roster, underpricedResult.before,
    'a forged price must not mutate the simulator root state');

  const underpricedWithoutLedger = action();
  underpricedWithoutLedger.skill = { name: 'Heal', cost: 0 };
  delete underpricedWithoutLedger.tokenTransition;
  const underpricedWithoutLedgerResult = chooseHeal(underpricedWithoutLedger);
  assert.equal(underpricedWithoutLedgerResult.failure?.code, 'STRATEGY_SKILL_COST_RULE_MISMATCH',
    'omitting an optional ledger must not allow a caller to falsify the canonical action price');
  assert.equal(underpricedWithoutLedgerResult.resolverCalls, 0);
  assert.deepEqual(underpricedWithoutLedgerResult.roster, underpricedWithoutLedgerResult.before);

  const mismatchedLedger = action();
  mismatchedLedger.skill = { name: 'Heal' };
  mismatchedLedger.tokenTransition.cost = 0;
  const mismatchedLedgerResult = chooseHeal(mismatchedLedger);
  assert.equal(mismatchedLedgerResult.failure?.code, 'STRATEGY_SKILL_COST_MISMATCH',
    'an explicit ledger must agree with the canonical price even when skill.cost metadata is omitted');
  assert.equal(mismatchedLedgerResult.failure?.expectedCost, healCost);
  assert.equal(mismatchedLedgerResult.failure?.actualCost, 0);
  assert.equal(mismatchedLedgerResult.resolverCalls, 0);
  assert.deepEqual(mismatchedLedgerResult.roster, mismatchedLedgerResult.before);

  const matchingLedger = action();
  matchingLedger.skill = { name: 'Heal' };
  matchingLedger.tokenTransition.cost = healCost;
  matchingLedger.tokenTransition.gain = 0;
  const matchingResult = chooseHeal(matchingLedger);
  assert.equal(matchingResult.failure, null,
    'an action with the canonical price and matching ledger remains simulatable');
  assert.equal(matchingResult.resolverCalls, 1);
  const receipt = matchingResult.decision.rankedActions[0].deterministic.tokenTransition;
  assert.equal(receipt.cost, healCost);
  assert.equal(receipt.afterCost, 10 - healCost);
  assert.equal(receipt.after, 10 - healCost,
    'the strategic simulator must settle the same canonical debit as NativeTransition');
  assert.deepEqual(matchingResult.roster, matchingResult.before,
    'successful counterfactual settlement must not mutate caller-owned state');


  // StrategicPolicy must consume the same explicit cap-knownness contract as
  // NativeTransition. A missing or null tokensMax may be materialized only
  // from the validated action ledger's max; own undefined/accessor state is
  // not treated as either absence or the explicit null sentinel.
  for (const maximumCase of ['null', 'absent']) {
    const candidate = action();
    candidate.skill = skillRules.getSkill('Heal');
    candidate.tokenTransition.cost = healCost;
    candidate.tokenTransition.gain = 0;
    const suppliedRoster = makeRoster();
    if (maximumCase === 'null') suppliedRoster[0].tokensMax = null;
    else delete suppliedRoster[0].tokensMax;
    const evaluatedStates = [];
    const result = chooseHeal(candidate, null, suppliedRoster, evaluatedState => {
      evaluatedStates.push(evaluatedState);
      return 0;
    });
    assert.equal(result.failure, null,
      maximumCase + ' token maximum should be accepted when the action ledger supplies the declared cap');
    assert.equal(result.resolverCalls, 1);
    const afterState = evaluatedStates.find(units => {
      const actor = units.find(unit => unit.id === 'token-ledger-owner');
      return actor && actor.tokens === 10 - healCost;
    });
    assert.ok(afterState,
      maximumCase + ' state evaluator must observe the actual detached post-action counterfactual');
    const afterActor = afterState.find(unit => unit.id === 'token-ledger-owner');
    assert.equal(afterActor.tokens, 10 - healCost,
      maximumCase + ' token maximum must preserve the shared post-cost settlement');
    assert.equal(afterActor.tokensMax, candidate.tokenTransition.max,
      maximumCase + ' token maximum must be materialized from the validated ledger cap');
    assert.deepEqual(result.roster, result.before,
      maximumCase + ' counterfactual must not mutate the caller-owned source roster');
    assert.equal(result.roster[0].tokensMax,
      maximumCase === 'null' ? null : undefined,
      maximumCase + ' source token maximum disposition must remain unchanged');
    if (maximumCase === 'absent') {
      assert.equal(Object.prototype.hasOwnProperty.call(result.roster[0], 'tokensMax'), false,
        'an absent source cap must remain absent after successful counterfactual settlement');
    }
  }

  {
    const candidate = action();
    candidate.skill = skillRules.getSkill('Heal');
    candidate.tokenTransition.cost = healCost;
    const suppliedRoster = makeRoster();
    Object.defineProperty(suppliedRoster[0], 'tokensMax', {
      value: undefined,
      writable: true,
      enumerable: true,
      configurable: true
    });
    let resolverCalls = 0;
    const result = chooseHeal(candidate, ({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), events: [], uncertainty: [] };
    }, suppliedRoster, null, false);
    assert.equal(result.failure?.code, 'STRATEGY_TOKEN_LEDGER_STATE_INVALID');
    assert.equal(result.failure?.field, 'tokensMax');
    assert.equal(result.failure?.reason, 'undefined_own_data');
    assert.equal(resolverCalls, 0,
      'own undefined maximum must reject before the strategic resolver');
    assert.equal(Object.prototype.hasOwnProperty.call(result.roster[0], 'tokensMax'), true);
    assert.equal(result.roster[0].tokensMax, undefined);
  }


  {
    const candidate = action();
    candidate.skill = skillRules.getSkill('Heal');
    candidate.tokenTransition.cost = healCost;
    const suppliedRoster = makeRoster();
    let maximumGetterCalls = 0;
    Object.defineProperty(suppliedRoster[0], 'tokensMax', {
      enumerable: true,
      configurable: true,
      get() {
        maximumGetterCalls += 1;
        return 40;
      }
    });
    let resolverCalls = 0;
    const result = chooseHeal(candidate, ({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), events: [], uncertainty: [] };
    }, suppliedRoster, null, false);
    assert.equal(result.failure?.code, 'STRATEGY_TOKEN_LEDGER_STATE_INVALID');
    assert.equal(result.failure?.field, 'tokensMax');
    assert.equal(result.failure?.reason, 'accessor');
    assert.equal(maximumGetterCalls, 0,
      'policy token maximum preflight must reject an accessor without invoking it');
    assert.equal(resolverCalls, 0,
      'an accessor-backed token maximum must reject before action resolver dispatch');
  }

  // A caller-owned row can poison ambient Object.freeze while the bounded
  // descriptor snapshot reads its token fields. The later cap-descriptor
  // record must use the intrinsic captured before that hostile callback.
  {
    const candidate = action();
    candidate.skill = skillRules.getSkill('Heal');
    candidate.tokenTransition.cost = healCost;
    candidate.tokenTransition.gain = 0;
    const suppliedRoster = makeRoster();
    const sourceActor = suppliedRoster[0];
    const before = structuredClone(sourceActor);
    const nativeGetOwn = Object.getOwnPropertyDescriptor;
    const originalFreeze = Object.freeze;
    let poisoned = false;
    let poisonedFreezeCalls = 0;
    suppliedRoster[0] = new Proxy(sourceActor, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'tokensMax' && !poisoned) {
          poisoned = true;
          Object.freeze = function () {
            poisonedFreezeCalls += 1;
            throw new Error('poisoned ambient Object.freeze during token descriptor snapshot');
          };
        }
        return nativeGetOwn(target, key);
      }
    });
    let resolverCalls = 0;
    const evaluatedStates = [];
    let decision = null;
    let failure = null;
    try {
      decision = StrategicPolicy.chooseStrategicMove({
        state: { combatants: suppliedRoster },
        actorId: 'token-ledger-owner',
        legalActions: [candidate],
        actionResolvers: {
          Heal({ state }) {
            resolverCalls += 1;
            return { afterState: state.slice(), events: [], uncertainty: [] };
          }
        },
        stateEvaluator(evaluatedState) {
          evaluatedStates.push(evaluatedState);
          return 0;
        },
        luckSamples: 0,
        nodeBudget: 16
      });
    } catch (error) {
      failure = error;
    } finally {
      Object.freeze = originalFreeze;
    }
    assert.equal(poisoned, true,
      'the source-row descriptor callback must poison the ambient freeze intrinsic');
    assert.equal(poisonedFreezeCalls, 0,
      'StrategicPolicy must not dispatch through the poisoned page-global freeze');
    assert.equal(failure, null,
      'the captured freeze intrinsic must preserve the supported token settlement');
    assert.ok(decision);
    assert.equal(resolverCalls, 1,
      'the supported token action remains executable after the hostile snapshot callback');
    const afterState = evaluatedStates.find(units => {
      const actor = units.find(unit => unit.id === 'token-ledger-owner');
      return actor && actor.tokens === 10 - healCost;
    });
    assert.ok(afterState,
      'the state evaluator must observe the settled detached counterfactual');
    assert.equal(afterState.find(unit => unit.id === 'token-ledger-owner').tokensMax, 40);
    assert.deepEqual(sourceActor, before,
      'the hostile snapshot and detached settlement must leave caller-owned input unchanged');
  }

  // The deterministic consumer uses the same shared settlement projection as
  // NativeTransition for both debit phases and the post-action life gate.
  for (const costPhase of ['before_action', 'after_action']) {
    const phased = action();
    phased.skill = skillRules.getSkill('Heal');
    phased.tokenTransition.cost = healCost;
    phased.tokenTransition.costPhase = costPhase;
    const phasedResult = chooseHeal(phased);
    assert.equal(phasedResult.failure, null, costPhase + ': policy settlement should succeed');
    const phasedReceipt = phasedResult.decision.rankedActions[0].deterministic.tokenTransition;
    assert.equal(phasedReceipt.afterCost, 10 - healCost);
    assert.equal(phasedReceipt.requestedGain, 4);
    assert.equal(phasedReceipt.eligibleGain, 4);
    assert.equal(phasedReceipt.appliedGain, 4);
    assert.equal(phasedReceipt.overflow, 0);
    assert.equal(phasedReceipt.after, 10 - healCost + 4);
    assert.equal(phasedReceipt.costPhase, costPhase);
    assert.deepEqual(phasedResult.roster, phasedResult.before,
      costPhase + ': the shared projection must keep the caller-owned root immutable');
  }

  const lethalGainAction = action();
  lethalGainAction.skill = skillRules.getSkill('Heal');
  lethalGainAction.tokenTransition.cost = healCost;
  lethalGainAction.tokenTransition.gain = 4;
  const lethalGain = chooseHeal(lethalGainAction, ({ state }) => {
    const afterState = state.slice();
    afterState[0] = { ...state[0], hp: 0, alive: false };
    return { afterState, events: [], uncertainty: [] };
  });
  assert.equal(lethalGain.failure, null,
    'a resolver-confirmed actor death is a valid post-action settlement input');
  const lethalReceipt = lethalGain.decision.rankedActions[0].deterministic.tokenTransition;
  assert.equal(lethalReceipt.requestedGain, 4,
    'the receipt preserves the declared gain even when the survival gate blocks it');
  assert.equal(lethalReceipt.eligibleGain, 0);
  assert.equal(lethalReceipt.gainAllowed, false);
  assert.equal(lethalReceipt.appliedGain, 0);
  assert.equal(lethalReceipt.after, 10 - healCost,
    'StrategicPolicy must apply the shared death-gated settlement rather than diverging from NativeTransition');
}

// An own undefined actor maximum is malformed, not the established null
// sentinel and not a genuinely absent field. Reject it before the resolver.
// A null sentinel may still be materialized, and a genuinely absent maximum
// may still be supplied from the explicit validated transition ledger.
{
  const rosterWithUndefined = makeRoster();
  Object.defineProperty(rosterWithUndefined[0], 'tokensMax', {
    value: undefined,
    writable: true,
    enumerable: true,
    configurable: true
  });
  const beforeUndefined = structuredClone(rosterWithUndefined);
  let resolverCalls = 0;
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  assert.throws(() => transitionWith(resolver)(rosterWithUndefined, action(), {
    rng: new RandomStream(755),
    eventKey: 'native-token-max-explicit-undefined'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_STATE_INVALID'
    && error.field === 'tokensMax'
    && error.reason === 'undefined_own_data',
  'a present undefined maximum must fail closed instead of acting like null');
  assert.equal(resolverCalls, 0,
    'an undefined own maximum must reject before the action resolver');
  assert.deepEqual(rosterWithUndefined, beforeUndefined,
    'rejecting an undefined maximum must leave the caller-owned ledger unchanged');

  const roster = makeRoster();
  delete roster[0].tokensMax;
  const before = structuredClone(roster);
  const result = transitionWith(noMutationResolver)(roster, action(), {
    rng: new RandomStream(755),
    eventKey: 'native-token-max-absent-explicit-ledger'
  });
  assert.equal(result.afterState[0].tokens, 9);
  assert.equal(result.afterState[0].tokensMax, 40,
    'an absent maximum may be supplied only by the explicit validated transition cap');
  assert.equal(Object.prototype.hasOwnProperty.call(roster[0], 'tokensMax'), false,
    'ledger settlement must not mutate the caller-owned source roster');
  assert.deepEqual(roster, before);
}

// A combatant ownKeys Proxy may poison the page iterator after the
// captured Reflect.ownKeys call. Native mechanic preflight must stay on its
// bounded indexed path, then reject the source accessor through its fixed
// mechanic-state error before clone, resolver or state mutation.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const target = roster[0];
  let iteratorPoisoned = false;
  let resolverCalls = 0;
  const originalIterator = Array.prototype[Symbol.iterator];
  Object.defineProperty(target, 'stunTurns', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('stunTurns getter must not execute');
    }
  });
  const hostileCombatant = new Proxy(target, {
    ownKeys(raw) {
      iteratorPoisoned = true;
      Array.prototype[Symbol.iterator] = function () {
        throw new Error('poisoned page Array iterator');
      };
      return Reflect.ownKeys(raw);
    }
  });
  roster[0] = hostileCombatant;
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let failure = null;
  try {
    transitionWith(resolver)(roster, action(), {
      rng: new RandomStream(756),
      eventKey: 'native-mechanic-ownkeys-iterator-poison'
    });
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype[Symbol.iterator] = originalIterator;
  }

  assert.equal(iteratorPoisoned, true,
    'the combatant ownKeys trap must poison the page iterator before mechanic membership checks');
  assert.equal(failure?.code, 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID',
    'mechanic-state preflight must return its fixed error instead of leaking the iterator poison');
  assert.equal(failure?.field, 'stunTurns');
  assert.equal(failure?.reason, 'accessor_or_non_enumerable');
  assert.equal(resolverCalls, 0, 'invalid mechanic state must not reach the registered resolver');
  assert.equal(target.tokens, before[0].tokens, 'rejected mechanic state must preserve token balance');
  assert.equal(target.tokensMax, before[0].tokensMax, 'rejected mechanic state must preserve token maximum');
  assert.equal(target.resource, before[0].resource, 'rejected mechanic state must preserve resource balance');
  assert.equal(roster[1].hp, before[1].hp, 'rejected mechanic state must preserve the target HP');
}

// Revoked combatant Proxies make even the captured Array.isArray intrinsic
// throw. Normalize that reflection failure before clone/resolver execution.
{
  const roster = makeRoster();
  const actor = roster[0];
  const before = structuredClone(roster);
  const revoked = Proxy.revocable(actor, {});
  revoked.revoke();
  roster[0] = revoked.proxy;
  let resolverCalls = 0;
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  assert.throws(() => transitionWith(resolver)(roster, action(), {
    rng: new RandomStream(757),
    eventKey: 'native-mechanic-revoked-combatant-proxy'
  }), error => error?.code === 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID'
    && error.field === 'roster'
    && error.reason === 'reflection_failure',
  'revoked combatant reflection must use the fixed mechanic-state error boundary');
  assert.equal(resolverCalls, 0, 'revoked combatants must not reach the resolver');
  assert.equal(actor.hp, before[0].hp, 'rejected combatant input must preserve actor HP');
  assert.equal(actor.tokens, before[0].tokens, 'rejected combatant input must preserve actor token balance');
  assert.equal(actor.resource, before[0].resource, 'rejected combatant input must preserve actor resource balance');
  assert.equal(roster[1].hp, before[1].hp, 'rejected combatant input must preserve target HP');
  assert.equal(roster[1].tokens, before[1].tokens, 'rejected combatant input must preserve target token balance');
}

// The ordinary resolver path retains the exact fixed-cost/after-action gain
// semantics while publishing the committed post-settlement token balance.
{
  const { result } = execute(noMutationResolver);
  const actor = result.afterState.find(unit => unit.id === 'token-ledger-owner');
  assert.equal(actor.tokens, 9);
  assert.equal(actor.tokensMax, 40);
  assert.equal(result.events[0].tokenCost, 5);
  assert.equal(result.events[0].tokenGain, 4);
  assert.equal(result.events[0].tokensAfter, 9);
}

// Cost timing is an explicit action-ledger input. A before-action debit is
// visible to the resolver, an after-action debit is not, and both paths settle
// exactly once to the same post-action balance under the declared contract.
{
  for (const costPhase of ['before_action', 'after_action']) {
    const roster = makeRoster();
    const beforeTokens = roster[0].tokens;
    let resolverSawTokens = null;
    const phasedAction = action();
    phasedAction.tokenTransition.costPhase = costPhase;
    const resolver = ({ state }) => {
      resolverSawTokens = state[0].tokens;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    };
    const result = transitionWith(resolver)(roster, phasedAction, {
      rng: new RandomStream(758),
      eventKey: 'native-token-cost-phase-' + costPhase
    });
    assert.equal(resolverSawTokens,
      costPhase === 'before_action' ? beforeTokens - 5 : beforeTokens,
      costPhase + ': resolver must observe the declared debit phase');
    assert.equal(result.afterState[0].tokens, 9,
      costPhase + ': one cost and one gain must settle to the same final balance');
    assert.equal(result.events[0].tokenCost, 5);
    assert.equal(result.events[0].tokenGain, 4);
    assert.equal(result.events[0].tokensAfter, 9);
    assert.equal(roster[0].tokens, beforeTokens,
      costPhase + ': detached transaction must not mutate the caller-owned root');
  }
}

// A confirmed boolean death suppresses only the alive-gated gain; the action
// cost still settles. A malformed or missing life flag must instead reject
// the transaction, because unknown life state is not evidence of death.
{
  const deadRoster = makeRoster();
  const deadResolver = ({ state }) => {
    const afterState = state.slice();
    afterState[0] = { ...state[0], alive: false, hp: 0 };
    return {
      afterState,
      mutations: [{ unitId: 'token-ledger-owner', fields: ['alive', 'hp'] }],
      uncertainty: []
    };
  };
  const deadResult = transitionWith(deadResolver)(deadRoster, action(), {
    rng: new RandomStream(759), eventKey: 'native-token-gain-suppressed-on-death'
  });
  assert.equal(deadResult.afterState[0].alive, false);
  assert.equal(deadResult.afterState[0].tokens, 5);
  assert.equal(deadResult.events[0].tokenGain, 0);
  assert.equal(deadResult.events[0].tokensAfter, 5);
  assert.equal(deadRoster[0].tokens, 10,
    'dead-actor settlement must leave the caller-owned root untouched');

  for (const malformedAlive of [null, 1, 'true']) {
    const roster = makeRoster();
    const before = structuredClone(roster);
    let resolvedActor = null;
    const malformedResolver = ({ state }) => {
      const afterState = state.slice();
      resolvedActor = { ...state[0], alive: malformedAlive };
      afterState[0] = resolvedActor;
      return {
        afterState,
        mutations: [{ unitId: 'token-ledger-owner', fields: ['alive'] }],
        uncertainty: []
      };
    };
    assert.throws(() => transitionWith(malformedResolver)(roster, action(), {
      rng: new RandomStream(760),
      eventKey: 'native-token-gain-unknown-life-' + String(malformedAlive)
    }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_STATE_INVALID'
      && error.field === 'alive'
      && error.reason === 'not_boolean',
    'malformed own-data alive value must not be silently treated as death');
    assert.equal(resolvedActor.tokens, 10,
      'invalid life knownness must fail before the token debit/gain write');
    assert.deepEqual(roster, before,
      'a rejected life-state gate must leave the caller-owned action root unchanged');
  }

  // The own-data contract distinguishes an absent field, an accessor and
  // a non-enumerable value. Accessor-backed alive must never execute a getter.
  {
    const cases = [
      {
        name: 'missing_own_data',
        makeActor(state, counters) {
          const actor = { ...state[0] };
          delete actor.alive;
          const inheritedLife = Object.create(null);
          Object.defineProperty(inheritedLife, 'alive', {
            configurable: true,
            enumerable: true,
            get() {
              counters.getterCalls += 1;
              throw new Error('inherited alive getter must not execute');
            }
          });
          Object.setPrototypeOf(actor, inheritedLife);
          return actor;
        },
        expectedReason: 'missing_own_data'
      },
      {
        name: 'accessor',
        makeActor(state, counters) {
          const actor = { ...state[0] };
          delete actor.alive;
          Object.defineProperty(actor, 'alive', {
            configurable: true,
            enumerable: true,
            get() {
              counters.getterCalls += 1;
              throw new Error('alive getter must not execute');
            }
          });
          return actor;
        },
        expectedReason: 'accessor'
      },
      {
        name: 'non_enumerable',
        makeActor(state) {
          const actor = { ...state[0] };
          Object.defineProperty(actor, 'alive', {
            configurable: true,
            enumerable: false,
            writable: true,
            value: true
          });
          return actor;
        },
        expectedReason: 'non_enumerable'
      }
    ];
    for (const testCase of cases) {
      const roster = makeRoster();
      const before = structuredClone(roster);
      const counters = { getterCalls: 0 };
      let resolvedActor = null;
      const resolver = ({ state }) => {
        const afterState = state.slice();
        resolvedActor = testCase.makeActor(state, counters);
        afterState[0] = resolvedActor;
        return {
          afterState,
          mutations: [{ unitId: 'token-ledger-owner', fields: ['alive'] }],
          uncertainty: []
        };
      };
      assert.throws(() => transitionWith(resolver)(roster, action(), {
        rng: new RandomStream(763),
        eventKey: 'native-token-life-descriptor-' + testCase.name
      }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_STATE_INVALID'
        && error.field === 'alive'
        && error.reason === testCase.expectedReason,
      testCase.name + ' alive descriptor must fail with its precise knownness reason');
      assert.equal(counters.getterCalls, 0,
        testCase.name + ' alive descriptor must not execute an accessor');
      assert.equal(resolvedActor.tokens, 10,
        testCase.name + ' alive descriptor must reject before token settlement');
      assert.equal(roster[0].tokens, 10,
        testCase.name + ' rejection must preserve caller-owned token balance');
      assert.equal(roster[0].resource, 0,
        testCase.name + ' rejection must preserve caller-owned resource balance');
      assert.equal(roster[0].resourceMax, 100);
      assert.deepEqual(roster, before,
        testCase.name + ' rejection must leave the caller-owned root unchanged');
    }
  }

  // The token-specific own-data requirement applies to the action actor,
  // not unrelated roster members. Other rows still pass through the existing
  // generic resolver validation path.
  {
    const roster = makeRoster();
    const before = structuredClone(roster);
    let resolvedOpponent = null;
    let opponentAliveGetterCalls = 0;
    const resolver = ({ state }) => {
      const afterState = state.slice();
      resolvedOpponent = { ...state[1] };
      delete resolvedOpponent.alive;
      Object.defineProperty(resolvedOpponent, 'alive', {
        configurable: true,
        enumerable: true,
        get() {
          opponentAliveGetterCalls += 1;
          throw new Error('non-actor alive getter must not execute');
        }
      });
      afterState[1] = resolvedOpponent;
      return {
        afterState,
        mutations: [{ unitId: 'token-ledger-target', fields: ['alive'] }],
        uncertainty: []
      };
    };
    assert.throws(() => transitionWith(resolver)(roster, action(), {
      rng: new RandomStream(765),
      eventKey: 'native-token-life-gate-actor-scope'
    }), error => error?.code === 'STRATEGY_NATIVE_ACTION_INPUT_INVALID'
      && error.field === 'roster[1].alive'
      && error.reason === 'accessor',
    'a non-actor accessor remains rejected by the existing general input boundary');
    assert.equal(opponentAliveGetterCalls, 0);
    assert.equal(roster[0].tokens, 10);
    assert.equal(roster[0].resource, 0);
    assert.equal(resolvedOpponent.tokens, 20);
    assert.deepEqual(roster, before);
  }

  // Even when the resolver returns a Proxy around an own boolean data
  // property, the gated validation must reuse the captured descriptor value
  // rather than invoking the Proxy's ordinary get trap for `alive`.
  {
    const roster = makeRoster();
    let aliveGetCalls = 0;
    let resolvedActor = null;
    const resolver = ({ state }) => {
      const target = { ...state[0] };
      resolvedActor = new Proxy(target, {
        get(object, key, receiver) {
          if (key === 'alive') {
            aliveGetCalls += 1;
            throw new Error('resolver Proxy alive get trap must not execute');
          }
          return Reflect.get(object, key, receiver);
        }
      });
      const afterState = state.slice();
      afterState[0] = resolvedActor;
      return {
        afterState,
        mutations: [{ unitId: 'token-ledger-owner', fields: ['alive'] }],
        uncertainty: []
      };
    };
    const result = transitionWith(resolver)(roster, action(), {
      rng: new RandomStream(764),
      eventKey: 'native-token-life-proxy-own-data'
    });
    assert.equal(aliveGetCalls, 0,
      'the Engine must use the own alive descriptor value, not a Proxy get trap');
    assert.equal(result.afterState[0].tokens, 9,
      'the confirmed-live actor completes the declared cost and gain once');
    assert.equal(roster[0].tokens, 10);
    assert.equal(roster[0].resource, 0);
    assert.equal(roster[0].resourceMax, 100);
  }

  const ungatedAction = action();
  ungatedAction.tokenTransition.gainOnlyIfActorAlive = false;
  const ungatedRoster = makeRoster();
  const ungatedResolver = ({ state }) => {
    const afterState = state.slice();
    afterState[0] = { ...state[0], alive: 'unknown' };
    return {
      afterState,
      mutations: [{ unitId: 'token-ledger-owner', fields: ['alive'] }],
      uncertainty: []
    };
  };
  assert.throws(() => transitionWith(ungatedResolver)(ungatedRoster, ungatedAction, {
    rng: new RandomStream(762), eventKey: 'native-token-life-ungated-resolver-validation'
  }), error => error?.code === 'STRATEGY_RESOLVER_HP_STATE_INVALID',
  'an action without alive-gated token gain keeps the existing generic resolver HP/alive error');
}

// Error metadata from this same settlement boundary must remain own data after
// caller-owned resolver reflection. Otherwise a hostile Error.prototype setter
// could replace the typed token error or throw while reporting unknown life.
{
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const originalDescriptors = {};
  const setters = { code: 0, field: 0, reason: 0 };
  const fields = ['code', 'field', 'reason'];
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    originalDescriptors[field] = nativeGetOwn(NativeError.prototype, field);
  }
  const roster = makeRoster();
  let descriptorTrapCalls = 0;
  let resolvedActor = null;
  let failure = null;
  const resolver = ({ state }) => {
    const afterState = state.slice();
    const rawActor = { ...state[0], alive: 'unknown' };
    resolvedActor = new Proxy(rawActor, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'alive' && descriptorTrapCalls === 0) {
          descriptorTrapCalls += 1;
          for (let index = 0; index < fields.length; index += 1) {
            const field = fields[index];
            nativeDefine(NativeError.prototype, field, {
              configurable: true,
              set() {
                setters[field] += 1;
                throw new NativeError('hostile Error.prototype.' + field + ' setter');
              }
            });
          }
        }
        return nativeGetOwn(target, key);
      }
    });
    afterState[0] = resolvedActor;
    return {
      afterState,
      mutations: [{ unitId: 'token-ledger-owner', fields: ['alive'] }],
      uncertainty: []
    };
  };
  try {
    transitionWith(resolver)(roster, action(), {
      rng: new RandomStream(761), eventKey: 'native-token-error-metadata-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (let index = 0; index < fields.length; index += 1) {
      const field = fields[index];
      if (originalDescriptors[field]) nativeDefine(NativeError.prototype, field, originalDescriptors[field]);
      else delete NativeError.prototype[field];
    }
  }
  assert.equal(descriptorTrapCalls, 1,
    'the caller-owned alive descriptor trap must poison inherited error metadata setters');
  assert.ok(failure instanceof NativeError);
  assert.equal(failure.code, 'STRATEGY_TOKEN_LEDGER_STATE_INVALID');
  assert.equal(failure.field, 'alive');
  assert.equal(failure.reason, 'not_boolean');
  assert.deepEqual(setters, { code: 0, field: 0, reason: 0 },
    'Native token failures must define own metadata without inherited setters');
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const descriptor = nativeGetOwn(failure, field);
    assert.ok(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value'),
      'token failure ' + field + ' must be an own data property');
    assert.equal(descriptor.value, failure[field]);
    assert.deepEqual(nativeGetOwn(NativeError.prototype, field), originalDescriptors[field]);
  }
  assert.equal(resolvedActor.tokens, 10,
    'malformed life state must reject before bridge-owned settlement writes');
  assert.equal(roster[0].tokens, 10);
}

// A combatant-row Proxy can poison inherited TypeError metadata while the
// Native snapshot is validating the token/resource own-data ledger. The ledger
// boundary must preserve its typed failure without invoking the reported getter.
{
  const NativeTypeError = TypeError;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const fields = ['code', 'field', 'reason'];
  const originalDescriptors = {};
  const setterCalls = { code: 0, field: 0, reason: 0 };
  for (const field of fields) {
    originalDescriptors[field] = nativeGetOwn(NativeTypeError.prototype, field);
  }
  let poisoned = false;
  let getterCalls = 0;
  let resolverCalls = 0;
  let failure = null;
  const roster = makeRoster();
  const sourceActor = roster[0];
  roster[0] = new Proxy(sourceActor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'tokens' && !poisoned) {
        poisoned = true;
        for (const field of fields) {
          nativeDefine(NativeTypeError.prototype, field, {
            configurable: true,
            set() { setterCalls[field] += 1; }
          });
        }
        return {
          get() { getterCalls += 1; return 10; },
          enumerable: true,
          configurable: true
        };
      }
      return nativeGetOwn(target, key);
    }
  });
  try {
    transitionWith(args => {
      resolverCalls += 1;
      return noMutationResolver(args);
    })(roster, action(), {
      rng: new RandomStream(780),
      eventKey: 'native-token-ledger-preflight-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (const field of fields) {
      if (originalDescriptors[field]) {
        nativeDefine(NativeTypeError.prototype, field, originalDescriptors[field]);
      } else {
        delete NativeTypeError.prototype[field];
      }
    }
  }
  assert.equal(poisoned, true,
    'the token descriptor callback must poison TypeError.prototype before ledger rejection');
  assert.ok(failure instanceof NativeTypeError);
  assert.equal(failure.code, 'STRATEGY_NATIVE_LEDGER_STATE_INVALID');
  assert.equal(failure.field, 'tokens');
  assert.equal(failure.reason, 'accessor');
  assert.equal(getterCalls, 0, 'a token ledger accessor must not be invoked');
  assert.equal(resolverCalls, 0, 'invalid token ledger state must reject before resolver dispatch');
  assert.deepEqual(setterCalls, { code: 0, field: 0, reason: 0 },
    'Native ledger errors must not dispatch through inherited TypeError metadata setters');
  for (const field of fields) {
    const descriptor = nativeGetOwn(failure, field);
    assert.ok(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value'),
      'Native ledger failure ' + field + ' must be own data');
    assert.equal(descriptor.value, failure[field]);
    assert.deepEqual(nativeGetOwn(NativeTypeError.prototype, field), originalDescriptors[field]);
  }
  assert.equal(sourceActor.tokens, 10,
    'rejected source token balance remains unchanged');
  assert.equal(sourceActor.resource, 0,
    'rejected source resource remains unchanged');
}

// An action Proxy can poison inherited Error metadata before the affordability
// check. The Engine must still return the typed token failure as own data and
// must not invoke the resolver or mutate the caller-owned roster.
{
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const originalCodeDescriptor = nativeGetOwn(NativeError.prototype, 'code');
  let poisoned = false;
  let setterCalls = 0;
  let resolverCalls = 0;
  let failure = null;
  const roster = makeRoster();
  roster[0].tokens = 4;
  const sourceAction = action();
  const hostileAction = new Proxy(sourceAction, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'tokenTransition' && !poisoned) {
        poisoned = true;
        nativeDefine(NativeError.prototype, 'code', {
          configurable: true,
          set() { setterCalls += 1; }
        });
      }
      return nativeGetOwn(target, key);
    }
  });
  try {
    transitionWith(args => {
      resolverCalls += 1;
      return noMutationResolver(args);
    })(roster, hostileAction, {
      rng: new RandomStream(781),
      eventKey: 'native-token-unaffordable-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    if (originalCodeDescriptor) nativeDefine(NativeError.prototype, 'code', originalCodeDescriptor);
    else delete NativeError.prototype.code;
  }
  assert.equal(poisoned, true,
    'the caller action descriptor trap must poison Error.prototype before token validation');
  assert.ok(failure instanceof NativeError);
  assert.equal(failure.code, 'STRATEGY_TOKEN_COST_UNAFFORDABLE',
    'unaffordable token failures retain their typed code after caller reflection');
  const codeDescriptor = nativeGetOwn(failure, 'code');
  assert.ok(codeDescriptor && Object.prototype.hasOwnProperty.call(codeDescriptor, 'value'),
    'unaffordable token error code must be an own data property');
  assert.equal(setterCalls, 0,
    'unaffordable token errors must not dispatch through Error.prototype.code');
  assert.equal(resolverCalls, 0,
    'an unaffordable action must fail before the resolver runs');
  assert.equal(roster[0].tokens, 4);
  assert.equal(roster[0].resource, 0);
  assert.deepEqual(nativeGetOwn(NativeError.prototype, 'code'), originalCodeDescriptor,
    'the exact original inherited error descriptor is restored');
}

// The action snapshot's own-data validator is also reached after caller
// Proxy descriptor callbacks. An accessor-backed tokenTransition must retain
// its typed metadata even when that callback poisons inherited Error setters.
{
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const fields = ['code', 'field', 'reason'];
  const originalDescriptors = {};
  const setterCalls = { code: 0, field: 0, reason: 0 };
  for (let index = 0; index < fields.length; index += 1) {
    originalDescriptors[fields[index]] = nativeGetOwn(NativeError.prototype, fields[index]);
  }
  let poisoned = false;
  let getterCalls = 0;
  let resolverCalls = 0;
  let failure = null;
  const roster = makeRoster();
  const sourceAction = action();
  const hostileAction = new Proxy(sourceAction, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'tokenTransition' && !poisoned) {
        poisoned = true;
        for (let index = 0; index < fields.length; index += 1) {
          const field = fields[index];
          nativeDefine(NativeError.prototype, field, {
            configurable: true,
            set() { setterCalls[field] += 1; }
          });
        }
        // The real property is configurable, so this Proxy may safely expose
        // an accessor descriptor without mutating the caller's action record.
        return {
          get() { getterCalls += 1; return target.tokenTransition; },
          enumerable: true,
          configurable: true
        };
      }
      return nativeGetOwn(target, key);
    }
  });
  try {
    transitionWith(args => {
      resolverCalls += 1;
      return noMutationResolver(args);
    })(roster, hostileAction, {
      rng: new RandomStream(783),
      eventKey: 'native-token-action-input-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (let index = 0; index < fields.length; index += 1) {
      const field = fields[index];
      if (originalDescriptors[field]) nativeDefine(NativeError.prototype, field, originalDescriptors[field]);
      else delete NativeError.prototype[field];
    }
  }
  assert.equal(poisoned, true,
    'the tokenTransition descriptor callback must poison Error metadata before the snapshot rejects it');
  assert.ok(failure instanceof NativeError);
  assert.equal(failure.code, 'STRATEGY_NATIVE_ACTION_INPUT_INVALID');
  assert.equal(failure.field, 'tokenTransition');
  assert.equal(failure.reason, 'accessor');
  assert.equal(getterCalls, 0, 'the reported tokenTransition accessor must never execute');
  assert.equal(resolverCalls, 0, 'an invalid action snapshot must reject before resolver dispatch');
  assert.deepEqual(setterCalls, { code: 0, field: 0, reason: 0 },
    'typed action-input metadata must not dispatch through Error.prototype setters');
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const descriptor = nativeGetOwn(failure, field);
    assert.ok(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value'),
      'action-input failure ' + field + ' must be own data');
    assert.equal(descriptor.value, failure[field]);
    assert.deepEqual(nativeGetOwn(NativeError.prototype, field), originalDescriptors[field]);
  }
  assert.equal(roster[0].tokens, 10);
  assert.equal(roster[0].resource, 0);
  assert.ok(nativeGetOwn(sourceAction, 'tokenTransition'),
    'the source action remains an own data record after Proxy descriptor substitution');
}

// A resolver-owned Proxy can poison Error metadata during descriptor preflight
// and then expose a conflicting final balance at settlement. The bridge must
// preserve the conflict code and expected/actual values without inherited
// setters, while leaving the caller-owned root untouched.
{
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const fields = ['code', 'expected', 'actual'];
  const originalDescriptors = {};
  const setterCalls = { code: 0, expected: 0, actual: 0 };
  for (let index = 0; index < fields.length; index += 1) {
    originalDescriptors[fields[index]] = nativeGetOwn(NativeError.prototype, fields[index]);
  }
  let tokenDescriptorCalls = 0;
  let poisoned = false;
  let resolvedActor = null;
  let failure = null;
  const roster = makeRoster();
  const resolver = ({ state }) => {
    const afterState = state.slice();
    const rawActor = { ...state[0] };
    resolvedActor = new Proxy(rawActor, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'tokens') {
          tokenDescriptorCalls += 1;
          if (tokenDescriptorCalls === 3 && !poisoned) {
            poisoned = true;
            nativeDefine(NativeError.prototype, 'code', {
              configurable: true,
              set() { setterCalls.code += 1; }
            });
            nativeDefine(NativeError.prototype, 'expected', {
              configurable: true,
              set() { setterCalls.expected += 1; }
            });
            nativeDefine(NativeError.prototype, 'actual', {
              configurable: true,
              set() { setterCalls.actual += 1; }
            });
            const descriptor = nativeGetOwn(target, key);
            return { ...descriptor, value: descriptor.value - 1 };
          }
        }
        return nativeGetOwn(target, key);
      }
    });
    afterState[0] = resolvedActor;
    return { afterState, mutations: [], uncertainty: [] };
  };
  try {
    transitionWith(resolver)(roster, action(), {
      rng: new RandomStream(782),
      eventKey: 'native-token-final-ledger-conflict-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (let index = 0; index < fields.length; index += 1) {
      const field = fields[index];
      if (originalDescriptors[field]) nativeDefine(NativeError.prototype, field, originalDescriptors[field]);
      else delete NativeError.prototype[field];
    }
  }
  assert.equal(poisoned, true,
    'a caller-controlled token descriptor callback must poison inherited Error metadata before settlement rejects');
  assert.ok(tokenDescriptorCalls >= 3,
    'preflight, detached before/after settlement snapshots and final ledger verification may each inspect the token descriptor');
  assert.ok(failure instanceof NativeError);
  assert.equal(failure.code, 'STRATEGY_TOKEN_LEDGER_CONFLICT');
  assert.equal(failure.expected, 10);
  assert.equal(failure.actual, 9);
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const descriptor = nativeGetOwn(failure, field);
    assert.ok(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value'),
      'final token conflict ' + field + ' must be own data');
    assert.equal(descriptor.value, failure[field]);
    assert.deepEqual(nativeGetOwn(NativeError.prototype, field), originalDescriptors[field]);
  }
  assert.deepEqual(setterCalls, { code: 0, expected: 0, actual: 0 },
    'the final token conflict must not dispatch through inherited Error metadata setters');
  assert.equal(resolvedActor.tokens, 10,
    'conflict detection must not mutate the resolver-owned token balance');
  assert.equal(roster[0].tokens, 10,
    'the failed settlement must preserve the original caller token balance');
  assert.equal(roster[0].resource, 0);
}

// A caller action Proxy can poison inherited TypeError metadata before
// the riderOutcomes own-data preflight rejects its accessor descriptor.
{
  const NativeTypeError = TypeError;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const fields = ['code', 'reason'];
  const originalDescriptors = Object.create(null);
  const setterCalls = { code: 0, reason: 0 };
  for (const field of fields) {
    originalDescriptors[field] = nativeGetOwn(NativeTypeError.prototype, field);
  }
  let poisoned = false;
  let getterCalls = 0;
  let resolverCalls = 0;
  let failure = null;
  const roster = makeRoster();
  const before = structuredClone(roster);
  const sourceAction = action();
  const hostileAction = new Proxy(sourceAction, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'riderOutcomes' && !poisoned) {
        poisoned = true;
        for (const field of fields) {
          nativeDefine(NativeTypeError.prototype, field, {
            configurable: true,
            set() { setterCalls[field] += 1; }
          });
        }
        return {
          get() { getterCalls += 1; return {}; },
          enumerable: true,
          configurable: true
        };
      }
      return nativeGetOwn(target, key);
    }
  });
  try {
    transitionWith(args => {
      resolverCalls += 1;
      return noMutationResolver(args);
    })(roster, hostileAction, {
      rng: new RandomStream(784),
      eventKey: 'native-rider-outcomes-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (const field of fields) {
      if (originalDescriptors[field]) nativeDefine(NativeTypeError.prototype, field, originalDescriptors[field]);
      else delete NativeTypeError.prototype[field];
    }
  }
  assert.equal(poisoned, true,
    'the action riderOutcomes descriptor trap must poison TypeError.prototype before rejection');
  assert.ok(failure instanceof NativeTypeError);
  assert.equal(failure.code, 'STRATEGY_NATIVE_ACTION_RIDER_OUTCOMES_INVALID');
  assert.equal(failure.reason, 'own_accessor');
  assert.equal(getterCalls, 0,
    'the accessor-backed riderOutcomes value must never execute');
  assert.equal(resolverCalls, 0,
    'invalid riderOutcomes must reject before the registered resolver');
  assert.deepEqual(setterCalls, { code: 0, reason: 0 },
    'riderOutcomes typed errors must not dispatch through inherited TypeError setters');
  for (const field of fields) {
    const descriptor = nativeGetOwn(failure, field);
    assert.ok(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value'),
      'riderOutcomes failure ' + field + ' must be own data');
    assert.equal(descriptor.value, failure[field]);
    assert.deepEqual(nativeGetOwn(NativeTypeError.prototype, field), originalDescriptors[field]);
  }
  assert.deepEqual(roster, before,
    'an invalid riderOutcomes accessor must preserve the caller-owned token/resource/HP state');
}

// A combatant ownKeys Proxy can poison inherited TypeError metadata before
// the Native Stun/Burn input validator rejects an accessor-backed mechanic.
{
  const NativeTypeError = TypeError;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const fields = ['code', 'field', 'reason'];
  const originalDescriptors = Object.create(null);
  const setterCalls = { code: 0, field: 0, reason: 0 };
  for (const field of fields) {
    originalDescriptors[field] = nativeGetOwn(NativeTypeError.prototype, field);
  }
  let poisoned = false;
  let getterCalls = 0;
  let resolverCalls = 0;
  let failure = null;
  const roster = makeRoster();
  const rawActor = roster[0];
  const beforeTokens = rawActor.tokens;
  const beforeResource = rawActor.resource;
  const beforeHp = rawActor.hp;
  Object.defineProperty(rawActor, 'stunTurns', {
    configurable: true,
    enumerable: true,
    get() { getterCalls += 1; return 1; }
  });
  roster[0] = new Proxy(rawActor, {
    ownKeys(target) {
      if (!poisoned) {
        poisoned = true;
        for (const field of fields) {
          nativeDefine(NativeTypeError.prototype, field, {
            configurable: true,
            set() { setterCalls[field] += 1; }
          });
        }
      }
      return Reflect.ownKeys(target);
    }
  });
  try {
    transitionWith(args => {
      resolverCalls += 1;
      return noMutationResolver(args);
    })(roster, action(), {
      rng: new RandomStream(785),
      eventKey: 'native-mechanic-state-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (const field of fields) {
      if (originalDescriptors[field]) nativeDefine(NativeTypeError.prototype, field, originalDescriptors[field]);
      else delete NativeTypeError.prototype[field];
    }
  }
  assert.equal(poisoned, true,
    'the combatant ownKeys trap must poison TypeError.prototype before mechanic-state rejection');
  assert.ok(failure instanceof NativeTypeError);
  assert.equal(failure.code, 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID');
  assert.equal(failure.field, 'stunTurns');
  assert.equal(failure.reason, 'accessor_or_non_enumerable');
  assert.equal(getterCalls, 0,
    'the combatant Stun accessor must never execute');
  assert.equal(resolverCalls, 0,
    'invalid combatant mechanic state must reject before resolver execution');
  assert.deepEqual(setterCalls, { code: 0, field: 0, reason: 0 },
    'mechanic-state typed errors must not dispatch through inherited TypeError setters');
  for (const field of fields) {
    const descriptor = nativeGetOwn(failure, field);
    assert.ok(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value'),
      'mechanic-state failure ' + field + ' must be own data');
    assert.equal(descriptor.value, failure[field]);
    assert.deepEqual(nativeGetOwn(NativeTypeError.prototype, field), originalDescriptors[field]);
  }
  assert.equal(rawActor.tokens, beforeTokens, 'failed mechanic preflight preserves tokens');
  assert.equal(rawActor.resource, beforeResource, 'failed mechanic preflight preserves resource');
  assert.equal(rawActor.hp, beforeHp, 'failed mechanic preflight preserves HP');
}

// A caller-owned action Proxy may poison Error.prototype while its own
// descriptors are captured. A later built-in Heal resolver rejection must
// still return the established typed error as own data rather than dispatching
// through that inherited setter.
{
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const fields = ['code'];
  const originalDescriptors = {};
  const setterCalls = { code: 0 };
  for (const field of fields) {
    originalDescriptors[field] = nativeGetOwn(NativeError.prototype, field);
  }
  let poisoned = false;
  let failure = null;
  const roster = makeRoster();
  // Heal is same-side only; use the second combatant as a living ally so the
  // resolver reaches the intentionally incomplete multiplier validation.
  roster[1].side = 'ally';
  const before = structuredClone(roster);
  const sourceAction = action();
  const hostileAction = new Proxy(sourceAction, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'turnBonus' && !poisoned) {
        poisoned = true;
        nativeDefine(NativeError.prototype, 'code', {
          configurable: true,
          set() { setterCalls.code += 1; }
        });
      }
      return nativeGetOwn(target, key);
    }
  });
  try {
    NativeTransition.createNativeActionTransition()(roster, hostileAction, {
      rng: new RandomStream(786),
      eventKey: 'native-heal-resolver-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    if (originalDescriptors.code) nativeDefine(NativeError.prototype, 'code', originalDescriptors.code);
    else delete NativeError.prototype.code;
  }
  assert.equal(poisoned, true,
    'the caller action descriptor trap must poison Error.prototype before built-in Heal validation');
  assert.ok(failure instanceof NativeError);
  assert.equal(failure.code, 'STRATEGY_HEAL_MULTIPLIER_INCOMPLETE',
    'the default Native Heal resolver preserves its precise typed validation failure');
  assert.equal(setterCalls.code, 0,
    'built-in Native resolver errors must not invoke inherited Error.prototype.code setters');
  const codeDescriptor = nativeGetOwn(failure, 'code');
  assert.ok(codeDescriptor && Object.prototype.hasOwnProperty.call(codeDescriptor, 'value'),
    'the built-in Heal resolver error code must be an own data property');
  assert.equal(codeDescriptor.value, 'STRATEGY_HEAL_MULTIPLIER_INCOMPLETE');
  assert.deepEqual(nativeGetOwn(NativeError.prototype, 'code'), originalDescriptors.code);
  assert.deepEqual(roster, before,
    'a rejected built-in Heal resolver must preserve the caller-owned participant roster');
}

// The built-in Revive resolver also runs after caller action reflection.
// Its typed same-side rejection must remain own data under the same hostile
// inherited setter without entering the Revive mutation path.
{
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const originalCodeDescriptor = nativeGetOwn(NativeError.prototype, 'code');
  let setterCalls = 0;
  let poisoned = false;
  let failure = null;
  const roster = makeRoster();
  const before = structuredClone(roster);
  const reviveSkill = skillRules.getSkill('Revive');
  const reviveAction = {
    ...action(),
    skill: reviveSkill,
    tokenTransition: {
      cost: reviveSkill.cost,
      gain: 0,
      max: 40,
      costPhase: 'after_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  };
  const hostileAction = new Proxy(reviveAction, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'turnBonus' && !poisoned) {
        poisoned = true;
        nativeDefine(NativeError.prototype, 'code', {
          configurable: true,
          set() { setterCalls += 1; }
        });
      }
      return nativeGetOwn(target, key);
    }
  });
  try {
    NativeTransition.createNativeActionTransition()(roster, hostileAction, {
      rng: new RandomStream(788),
      eventKey: 'native-revive-resolver-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    if (originalCodeDescriptor) nativeDefine(NativeError.prototype, 'code', originalCodeDescriptor);
    else delete NativeError.prototype.code;
  }
  assert.equal(poisoned, true);
  assert.ok(failure instanceof NativeError);
  assert.equal(failure.code, 'STRATEGY_REVIVE_TARGET_NOT_ALLY',
    'the default Revive resolver must preserve its precise same-side validation failure');
  assert.equal(setterCalls, 0,
    'Revive resolver failures must not invoke inherited Error.prototype.code setters');
  const codeDescriptor = nativeGetOwn(failure, 'code');
  assert.ok(codeDescriptor && Object.prototype.hasOwnProperty.call(codeDescriptor, 'value'));
  assert.equal(codeDescriptor.value, 'STRATEGY_REVIVE_TARGET_NOT_ALLY');
  assert.deepEqual(nativeGetOwn(NativeError.prototype, 'code'), originalCodeDescriptor);
  assert.deepEqual(roster, before,
    'a rejected built-in Revive resolver must preserve caller-owned tokens, HP and shields');
}

// The built-in Sanctified Breach resolver also runs after caller action
// reflection. A class-kit rejection must retain both typed code and the
// allowed-class diagnostic as own data, without applying any party modifier.
{
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const fields = ['code', 'allowedClasses'];
  const originalDescriptors = {};
  const setterCalls = { code: 0, allowedClasses: 0 };
  for (const field of fields) {
    originalDescriptors[field] = nativeGetOwn(NativeError.prototype, field);
  }
  let poisoned = false;
  let failure = null;
  const roster = makeRoster();
  roster[0].class = 'UnlistedClass';
  const before = structuredClone(roster);
  const skill = skillRules.getSkill('Sanctified Breach');
  const supportAction = {
    ...action(),
    skill,
    tokenTransition: {
      cost: skill.cost,
      gain: 0,
      max: 40,
      costPhase: 'after_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  };
  const hostileAction = new Proxy(supportAction, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'turnBonus' && !poisoned) {
        poisoned = true;
        for (const field of fields) {
          nativeDefine(NativeError.prototype, field, {
            configurable: true,
            set() { setterCalls[field] += 1; }
          });
        }
      }
      return nativeGetOwn(target, key);
    }
  });
  try {
    NativeTransition.createNativeActionTransition()(roster, hostileAction, {
      rng: new RandomStream(789),
      eventKey: 'native-sanctified-breach-resolver-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (const field of fields) {
      if (originalDescriptors[field]) nativeDefine(NativeError.prototype, field, originalDescriptors[field]);
      else delete NativeError.prototype[field];
    }
  }
  assert.equal(poisoned, true);
  assert.ok(failure instanceof NativeError);
  assert.equal(failure.code, 'STRATEGY_SKILL_NOT_IN_CLASS_KIT');
  assert.ok(Array.isArray(failure.allowedClasses));
  assert.ok(failure.allowedClasses.length > 0,
    'the typed class-kit rejection preserves the canonical allowed-class diagnostic');
  assert.deepEqual(setterCalls, { code: 0, allowedClasses: 0 },
    'Sanctified Breach errors must not invoke inherited metadata setters');
  for (const field of fields) {
    const descriptor = nativeGetOwn(failure, field);
    assert.ok(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value'),
      'Sanctified Breach ' + field + ' must be own data');
    assert.equal(descriptor.value, failure[field]);
    assert.deepEqual(nativeGetOwn(NativeError.prototype, field), originalDescriptors[field]);
  }
  assert.deepEqual(roster, before,
    'a rejected Sanitified Breach resolver must preserve caller tokens, resources, HP and effects');
}

// Sanctified Breach also reaches a typed failure after the same action
// snapshot boundary. An under-declared party target count must preserve both
// expected/actual diagnostics as own data when Error.prototype is poisoned.
{
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const fields = ['code', 'expected', 'actual'];
  const originalDescriptors = Object.create(null);
  const setterCalls = { code: 0, expected: 0, actual: 0 };
  for (const field of fields) {
    originalDescriptors[field] = nativeGetOwn(NativeError.prototype, field);
  }
  let poisoned = false;
  let failure = null;
  const roster = makeRoster();
  const before = structuredClone(roster);
  const breachSkill = skillRules.getSkill('Sanctified Breach');
  const breachAction = {
    ...action(),
    skill: breachSkill,
    tokenTransition: {
      cost: breachSkill.cost,
      gain: 0,
      max: 40,
      costPhase: 'after_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    },
    expiryClock: 'recipient_owner_turn',
    buffRate: 0.10,
    durationFullTurns: 1,
    targetCount: 0
  };
  const hostileAction = new Proxy(breachAction, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'turnBonus' && !poisoned) {
        poisoned = true;
        for (const field of fields) {
          nativeDefine(NativeError.prototype, field, {
            configurable: true,
            set() { setterCalls[field] += 1; }
          });
        }
      }
      return nativeGetOwn(target, key);
    }
  });
  try {
    NativeTransition.createNativeActionTransition()(roster, hostileAction, {
      rng: new RandomStream(789),
      eventKey: 'native-sanctified-breach-resolver-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (const field of fields) {
      if (originalDescriptors[field]) nativeDefine(NativeError.prototype, field, originalDescriptors[field]);
      else delete NativeError.prototype[field];
    }
  }
  assert.equal(poisoned, true,
    'the Sanctified Breach action descriptor trap must poison Error.prototype before resolver rejection');
  assert.ok(failure instanceof NativeError);
  assert.equal(failure.code, 'STRATEGY_SANCTIFIED_BREACH_TARGET_COUNT_MISMATCH');
  assert.equal(failure.expected, 1,
    'Sanctified Breach must preserve the exact observed living-party recipient count');
  assert.equal(failure.actual, 0,
    'Sanctified Breach must preserve the exact declared target count');
  assert.deepEqual(setterCalls, { code: 0, expected: 0, actual: 0 },
    'Sanctified Breach typed diagnostics must not invoke inherited Error.prototype setters');
  for (const field of fields) {
    const descriptor = nativeGetOwn(failure, field);
    assert.ok(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value'),
      'Sanctified Breach failure ' + field + ' must be an own data property');
    assert.equal(descriptor.value, failure[field]);
    assert.deepEqual(nativeGetOwn(NativeError.prototype, field), originalDescriptors[field]);
  }
  assert.deepEqual(roster, before,
    'a rejected Sanctified Breach must preserve caller-owned HP, tokens, resources and effect ledgers');
}

// The direct Native attack branch must publish the same shared token
// settlement projection as capture-backed non-attack resolvers. Use a real
// maintained nonzero-cost skill with no special rider so this exercises the
// attack finish/re-brand path without inventing any action mechanics.
{
  const roster = makeRoster();
  const attacker = roster[0];
  const defender = roster[1];
  attacker.class = 'Warrior';
  defender.class = 'Paladin';
  for (const unit of roster) {
    Object.assign(unit, {
      attackCore: 100,
      attackEquipment: 0,
      petAttackContribution: 0,
      defenseCore: 100,
      defenseEquipment: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      critChance: 0,
      critMultiplier: 1.5,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1.5
    });
  }
  // Make the direct attack damage-bearing against the bounded defender profile;
  // token parity should cover a real exchange, not only a zero-damage resolution.
  attacker.attackCore = 500;
  const skill = skillRules.getSkill('Ironclad Strike');
  const supplied = {
    ...action(),
    skill,
    turnBonus: 1,
    tokenTransition: {
      cost: skill.cost,
      gain: 2,
      max: 40,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    },
    procConfig: [],
    procCatalogComplete: true,
    riderOutcomes: {}
  };
  const before = structuredClone(roster);
  const result = NativeTransition.createNativeActionTransition()(roster, supplied, {
    rng: new RandomStream(788),
    eventKey: 'native-attack-token-settlement-parity'
  });

  assert.equal(skill.cost, 6,
    'Ironclad Strike retains its maintained canonical six-token cost');
  assert.equal(result.afterState[0].tokens, 6,
    'the attack path debits six tokens before resolving, then applies the two-token gain once');
  assert.equal(result.afterState[0].tokensMax, 40);
  assert.ok(result.afterState[0].alive,
    'the survival-gated gain is applied only to the actor that remains alive');
  assert.ok(result.afterState[1].hp < before[1].hp,
    'the test must exercise a completed Native attack, not only token bookkeeping');
  assert.equal(result.events.length, 1);
  const settlement = result.events[0].tokenSettlement;
  assert.deepEqual({
    before: settlement.before,
    cost: settlement.cost,
    costPhase: settlement.costPhase,
    afterCost: settlement.afterCost,
    gainPhase: settlement.gainPhase,
    declaredGain: settlement.declaredGain,
    requestedGain: settlement.requestedGain,
    appliedGain: settlement.appliedGain,
    overflow: settlement.overflow,
    after: settlement.after,
    max: settlement.max
  }, {
    before: 10,
    cost: 6,
    costPhase: 'before_action',
    afterCost: 4,
    gainPhase: 'after_action',
    declaredGain: 2,
    requestedGain: 2,
    appliedGain: 2,
    overflow: 0,
    after: 6,
    max: 40
  }, 'the Native attack event exposes the exact shared settlement projection');
  assert.deepEqual(roster, before,
    'successful Native attack settlement must leave the caller-owned source roster unchanged');
}

// A caller action Proxy can poison Error.prototype before the later
// attacker validation checks a state-derived crit multiplier. The maintained
// combatant validator must preserve its exact typed error and unit identity.
{
  const NativeError = Error;
  const nativeDefine = Object.defineProperty;
  const nativeGetOwn = Object.getOwnPropertyDescriptor;
  const fields = ['code', 'unitId'];
  const originalDescriptors = {};
  const setterCalls = { code: 0, unitId: 0 };
  for (const field of fields) {
    originalDescriptors[field] = nativeGetOwn(NativeError.prototype, field);
  }
  let poisoned = false;
  let failure = null;
  const roster = makeRoster();
  const attacker = roster[0];
  Object.assign(attacker, {
    attackCore: 100,
    attackEquipment: 0,
    petAttackContribution: 0,
    defenseCore: 100,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0,
    critChance: 0.5
  });
  delete attacker.critMultiplier;
  Object.assign(roster[1], {
    defenseCore: 100,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  const before = structuredClone(roster);
  const attackSkill = skillRules.getSkill('Slash');
  const attackAction = {
    ...action(),
    skill: attackSkill,
    tokenTransition: {
      cost: attackSkill.cost,
      gain: 0,
      max: 40,
      costPhase: 'after_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  };
  const hostileAction = new Proxy(attackAction, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'turnBonus' && !poisoned) {
        poisoned = true;
        for (const field of fields) {
          nativeDefine(NativeError.prototype, field, {
            configurable: true,
            set() { setterCalls[field] += 1; }
          });
        }
      }
      return nativeGetOwn(target, key);
    }
  });
  try {
    NativeTransition.createNativeActionTransition()(roster, hostileAction, {
      rng: new RandomStream(787),
      eventKey: 'native-attacker-validator-error-own-data'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (const field of fields) {
      if (originalDescriptors[field]) nativeDefine(NativeError.prototype, field, originalDescriptors[field]);
      else delete NativeError.prototype[field];
    }
  }
  assert.equal(poisoned, true,
    'the action descriptor trap must poison Error.prototype before attacker validation');
  assert.ok(failure instanceof NativeError);
  assert.equal(failure.code, 'STRATEGY_CRIT_MULTIPLIER_MISSING');
  assert.equal(failure.unitId, attacker.id);
  assert.deepEqual(setterCalls, { code: 0, unitId: 0 },
    'combatant validation must not dispatch through inherited Error metadata setters');
  for (const field of fields) {
    const descriptor = nativeGetOwn(failure, field);
    assert.ok(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value'),
      'combatant validation ' + field + ' must be own data');
    assert.equal(descriptor.value, failure[field]);
    assert.deepEqual(nativeGetOwn(NativeError.prototype, field), originalDescriptors[field]);
  }
  assert.deepEqual(roster, before,
    'a failed combatant validation must preserve caller tokens, resources, HP and stats');
}

// The action snapshot must detach the entire nested caller-owned data
// graph before structuredClone. Plain nested getters in skill, procConfig or
// modifiers must fail before a resolver, token settlement or resource change.
{
  const cases = [
    {
      label: 'skill-name',
      field: 'action.skill.name',
      install(invalidAction, onGetter) {
        const skill = { ...invalidAction.skill };
        Object.defineProperty(skill, 'name', {
          enumerable: true,
          configurable: true,
          get() { onGetter(); return 'Heal'; }
        });
        invalidAction.skill = skill;
      }
    },
    {
      label: 'proc-config-chance',
      field: 'action.procConfig.0.chance',
      install(invalidAction, onGetter) {
        const proc = { id: 'nested-proc' };
        Object.defineProperty(proc, 'chance', {
          enumerable: true,
          configurable: true,
          get() { onGetter(); return 0.25; }
        });
        invalidAction.procConfig = [proc];
      }
    },
    {
      label: 'modifier-value',
      field: 'action.modifiers.damage.value',
      install(invalidAction, onGetter) {
        const damage = {};
        Object.defineProperty(damage, 'value', {
          enumerable: true,
          configurable: true,
          get() { onGetter(); return 2; }
        });
        invalidAction.modifiers = { damage };
      }
    }
  ];

  for (const item of cases) {
    let getterCalls = 0;
    let resolverCalls = 0;
    const roster = makeRoster();
    const invalidAction = action();
    item.install(invalidAction, () => { getterCalls += 1; });
    const resolver = ({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    };

    assert.throws(() => transitionWith(resolver)(roster, invalidAction, {
      rng: new RandomStream(750), eventKey: 'native-action-nested-own-data-' + item.label
    }), error => error?.code === 'STRATEGY_NATIVE_ACTION_INPUT_INVALID'
      && error.field === item.field
      && error.reason === 'accessor',
    item.label + ': nested getters must be rejected during descriptor snapshotting');

    assert.equal(getterCalls, 0, item.label + ': nested caller getter must never execute');
    assert.equal(resolverCalls, 0, item.label + ': invalid nested data must not reach the resolver');
    assert.equal(roster[0].tokens, 10, item.label + ': token balance remains unchanged');
    assert.equal(roster[0].tokensMax, 40, item.label + ': token maximum remains unchanged');
    assert.equal(roster[0].resource, 0, item.label + ': resource balance remains unchanged');
    assert.equal(roster[1].hp, 1000, item.label + ': target state remains unchanged');
  }
}

// Nested action snapshot limits apply across the entire action graph,
// not independently per top-level field, and individual strings are bounded.
{
  const roster = makeRoster();
  const longStringAction = action();
  longStringAction.skill = {
    name: 'Heal',
    kind: 'support',
    description: 'x'.repeat(16385)
  };
  assert.throws(() => transitionWith(noMutationResolver)(roster, longStringAction, {
    rng: new RandomStream(752), eventKey: 'native-action-string-limit'
  }), error => error?.code === 'STRATEGY_NATIVE_ACTION_INPUT_INVALID'
    && error.field === 'action.skill.description'
    && error.reason === 'string_limit_exceeded');
  assert.equal(roster[0].tokens, 10);
  assert.equal(roster[0].resource, 0);

  const aggregateAction = action();
  aggregateAction.skill = { name: 'Heal', kind: 'support' };
  aggregateAction.modifiers = {
    payload: Array.from({ length: 6 }, () => 'y'.repeat(12000))
  };
  assert.throws(() => transitionWith(noMutationResolver)(roster, aggregateAction, {
    rng: new RandomStream(753), eventKey: 'native-action-total-string-budget'
  }), error => error?.code === 'STRATEGY_NATIVE_ACTION_INPUT_INVALID'
    && error.field === 'action.modifiers.payload.5'
    && error.reason === 'string_budget_exceeded');
  assert.equal(roster[0].tokens, 10);
  assert.equal(roster[0].resource, 0);
}

// Nested own-data snapshots must not depend on shared collection
// iterators after a caller Proxy trap runs. A modifiers ownKeys trap can
// replace either iterator before the detached action is rebuilt; every
// descriptor-backed member must still reach the resolver unchanged.
{
  for (const poisonedKind of ['array', 'map']) {
    const roster = makeRoster();
    const supplied = action();
    let resolverCalls = 0;
    let observedDamageModifier = null;
    const rawModifiers = { damage: { value: 2 } };
    const originalArrayIterator = Array.prototype[Symbol.iterator];
    const originalMapIterator = Map.prototype[Symbol.iterator];
    supplied.modifiers = new Proxy(rawModifiers, {
      ownKeys(target) {
        if (poisonedKind === 'array') {
          Array.prototype[Symbol.iterator] = function () {
            if (this.length === 1 && this[0] === 'damage') {
              return { next: () => ({ done: true }) };
            }
            return originalArrayIterator.call(this);
          };
        } else {
          Map.prototype[Symbol.iterator] = function () {
            if (this.size === 7) {
              return { next: () => ({ done: true }) };
            }
            return originalMapIterator.call(this);
          };
        }
        return Reflect.ownKeys(target);
      }
    });
    const resolver = ({ state, action: detachedAction }) => {
      // Limit the poison to the descriptor-snapshot boundary so later
      // independent Engine collection consumers run with their original APIs.
      Array.prototype[Symbol.iterator] = originalArrayIterator;
      Map.prototype[Symbol.iterator] = originalMapIterator;
      resolverCalls += 1;
      observedDamageModifier = detachedAction.modifiers.damage.value;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    };
    let result = null;
    let failure = null;
    try {
      result = transitionWith(resolver)(roster, supplied, {
        rng: new RandomStream(poisonedKind === 'array' ? 754 : 755),
        eventKey: 'native-nested-own-data-iterator-' + poisonedKind
      });
    } catch (error) {
      failure = error;
    } finally {
      Array.prototype[Symbol.iterator] = originalArrayIterator;
      Map.prototype[Symbol.iterator] = originalMapIterator;
    }

    assert.equal(failure, null,
      poisonedKind + ': a nested ownKeys trap must not interrupt descriptor-only action snapshotting');
    assert.equal(resolverCalls, 1,
      poisonedKind + ': the valid action must still reach its registered resolver');
    assert.equal(observedDamageModifier, 2,
      poisonedKind + ': nested modifiers must not be silently dropped during snapshotting');
    assert.equal(result.afterState.find(unit => unit.id === 'token-ledger-owner').tokens, 9);
    assert.equal(roster[0].tokens, 10,
      poisonedKind + ': the caller-owned roster remains unchanged');
  }
}

// A custom resolver may not replace the bridge-owned token balance with an
// accessor which claims to be unchanged. The validator must reject by
// descriptor before invoking either getter or setter.
{
  let getterCalls = 0;
  let setterCalls = 0;
  const roster = makeRoster();
  const failure = (() => {
    try {
      transitionWith(({ state }) => {
        Object.defineProperty(state[0], 'tokens', {
          configurable: true,
          enumerable: true,
          get() { getterCalls += 1; return 10; },
          set() { setterCalls += 1; }
        });
        return { afterState: state.slice(), mutations: [], uncertainty: [] };
      })(roster, action(), {
        rng: new RandomStream(732), eventKey: 'native-token-ledger-accessor'
      });
      return null;
    } catch (error) {
      return error;
    }
  })();
  assert.equal(failure?.code, 'STRATEGY_TOKEN_LEDGER_STATE_INVALID');
  assert.equal(failure?.field, 'tokens');
  assert.equal(failure?.reason, 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(setterCalls, 0);
  assert.equal(roster[0].tokens, 10,
    'a resolver-owned accessor must not mutate the caller-owned source roster');
}

// A Proxy get trap cannot override a token value that was already
// established by a valid own data descriptor. Resolver-mutation validation
// must reuse its descriptor snapshot all the way through the manifest audit.
{
  let tokenGetCalls = 0;
  const roster = makeRoster();
  const proxyActor = new Proxy(roster[0], {
    get(target, key, receiver) {
      if (key === 'tokens' || key === 'tokensMax') {
        tokenGetCalls += 1;
        return 0;
      }
      return Reflect.get(target, key, receiver);
    }
  });
  const tokenLedger = {
    before: 10, afterCost: 5, cost: 5,
    costPhase: 'after_action'
  };
  const validated = NativeTransition.validateResolverMutation(
    roster, [proxyActor, roster[1]], { mutations: [] }, action(), tokenLedger
  );
  assert.strictEqual(validated[0], proxyActor);
  assert.equal(tokenGetCalls, 0,
    'resolver token validation and manifest comparison must never invoke token [[Get]] traps');
}

// Reflect.set returning true is not proof of settlement. Roll the exact token
// descriptor back when a Proxy acknowledges but discards the requested value.
{
  let setCalls = 0;
  let rawActor;
  const roster = makeRoster();
  assert.throws(() => transitionWith(({ state }) => {
    rawActor = state[0];
    const proxyActor = new Proxy(rawActor, {
      set(target, key, value) {
        if (key === 'tokens') {
          setCalls += 1;
          return true;
        }
        return Reflect.set(target, key, value, target);
      }
    });
    return { afterState: [proxyActor, state[1]], mutations: [], uncertainty: [] };
  })(roster, action(), {
    rng: new RandomStream(733), eventKey: 'native-token-ledger-noop-write'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
    && error.field === 'tokens' && error.reason === 'postcondition_mismatch');
  assert.equal(setCalls, 1);
  assert.equal(rawActor.tokens, 10);
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokens'), {
    value: 10, writable: true, enumerable: true, configurable: true
  });
  assert.equal(roster[0].tokens, 10);
}

// A token setter can partially commit both ledger fields and then throw.
// The bridge must restore the exact original descriptor pair before surfacing
// the typed write failure; an exception is not evidence that no write occurred.
{
  let rawActor;
  let setCalls = 0;
  const roster = makeRoster();
  const originalTokens = Object.getOwnPropertyDescriptor(roster[0], 'tokens');
  const originalTokensMax = Object.getOwnPropertyDescriptor(roster[0], 'tokensMax');
  const originalRoster = structuredClone(roster);

  assert.throws(() => transitionWith(({ state }) => {
    rawActor = state[0];
    const proxyActor = new Proxy(rawActor, {
      set(target, key, value) {
        if (key === 'tokens') {
          setCalls += 1;
          // Simulate a partially accepted write: the balance changes and a
          // collateral cap edit lands before the setter reports failure.
          Reflect.set(target, 'tokens', value, target);
          Reflect.set(target, 'tokensMax', 39, target);
          throw new Error('token setter failed after partial ledger mutation');
        }
        return Reflect.set(target, key, value, target);
      }
    });
    return { afterState: [proxyActor, state[1]], mutations: [], uncertainty: [] };
  })(roster, action(), {
    rng: new RandomStream(7332),
    eventKey: 'native-token-ledger-throwing-setter-rollback'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
    && error.field === 'tokens' && error.reason === 'write_threw');

  assert.equal(setCalls, 1,
    'the bridge must report the single throwing token-write attempt');
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokens'), originalTokens,
    'rollback must restore the exact pre-write token descriptor after a partial balance write');
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokensMax'), originalTokensMax,
    'rollback must undo a collateral cap mutation made before the setter throws');
  assert.deepEqual(roster, originalRoster,
    'a failed throwing-setter transaction must leave the caller-owned roster unchanged');
}

// The explicit null sentinel remains distinct from absence and own undefined:
 // it may be materialized from the validated action cap on the detached result,
 // while the caller-owned source descriptor stays null.
{
  const roster = makeRoster({ tokensMax: null });
  const beforeDescriptor = Object.getOwnPropertyDescriptor(roster[0], 'tokensMax');
  const result = transitionWith(noMutationResolver)(roster, action(), {
    rng: new RandomStream(7331), eventKey: 'native-token-max-null-sentinel-materialize'
  });
  assert.equal(result.afterState[0].tokensMax, 40,
    'the explicit null sentinel materializes only from the validated transition cap');
  assert.deepEqual(Object.getOwnPropertyDescriptor(roster[0], 'tokensMax'), beforeDescriptor,
    'successful settlement must not mutate the caller-owned explicit null sentinel');
}

// A no-op max write must restore the original explicit-null descriptor if the
// Proxy acknowledges materialization without storing the validated cap.
{
  let maxSetCalls = 0;
  let rawActor;
  const roster = makeRoster({ tokensMax: null });
  assert.throws(() => transitionWith(({ state }) => {
    rawActor = state[0];
    const proxyActor = new Proxy(rawActor, {
      set(target, key, value) {
        if (key === 'tokensMax') {
          maxSetCalls += 1;
          return true;
        }
        return Reflect.set(target, key, value, target);
      }
    });
    return { afterState: [proxyActor, state[1]], mutations: [], uncertainty: [] };
  })(roster, action(), {
    rng: new RandomStream(7341), eventKey: 'native-token-max-null-noop-rollback'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
    && error.field === 'tokensMax' && error.reason === 'postcondition_mismatch');
  assert.equal(maxSetCalls, 1);
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokens'), {
    value: 10, writable: true, enumerable: true, configurable: true
  });
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokensMax'), {
    value: null, writable: true, enumerable: true, configurable: true
  }, 'failed transaction must restore the exact explicit-null maximum descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(roster[0], 'tokensMax'), {
    value: null, writable: true, enumerable: true, configurable: true
  });
}

// A genuinely absent maximum is materialized through defineProperty as part
// of the same ledger write. A Proxy acknowledgement without storage must fail,
// restore the original pair and leave the maximum absent.
{
  let maxDefineCalls = 0;
  let rawActor;
  const roster = makeRoster();
  delete roster[0].tokensMax;
  assert.throws(() => transitionWith(({ state }) => {
    rawActor = state[0];
    const proxyActor = new Proxy(rawActor, {
      defineProperty(target, key, descriptor) {
        if (key === 'tokensMax') {
          maxDefineCalls += 1;
          return true;
        }
        return Reflect.defineProperty(target, key, descriptor);
      }
    });
    return { afterState: [proxyActor, state[1]], mutations: [], uncertainty: [] };
  })(roster, action(), {
    rng: new RandomStream(734), eventKey: 'native-token-ledger-absent-max-noop'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
    && error.field === 'tokensMax' && error.reason === 'missing_own_data');
  assert.equal(maxDefineCalls, 1);
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokens'), {
    value: 10, writable: true, enumerable: true, configurable: true
  });
  assert.equal(Object.prototype.hasOwnProperty.call(rawActor, 'tokensMax'), false);
  assert.equal(roster[0].tokens, 10);
  assert.equal(Object.prototype.hasOwnProperty.call(roster[0], 'tokensMax'), false);
}

// A reverse-order rollback trap can corrupt the already-restored maximum. The
// maximum is genuinely absent at the start; a Proxy acknowledges its materialize
// write without storing it, then corrupts absence while the outer transaction
// restores the original token balance.
{
  let rawActor;
  const roster = makeRoster();
  delete roster[0].tokensMax;
  assert.throws(() => transitionWith(({ state }) => {
    rawActor = state[0];
    const proxyActor = new Proxy(rawActor, {
      defineProperty(target, key, descriptor) {
        if (key === 'tokensMax') return true;
        const accepted = Reflect.defineProperty(target, key, descriptor);
        if (accepted && key === 'tokens' && Object.is(descriptor.value, 10)) {
          Reflect.defineProperty(target, 'tokensMax', {
            value: 40, writable: true, enumerable: true, configurable: true
          });
        }
        return accepted;
      }
    });
    return { afterState: [proxyActor, state[1]], mutations: [], uncertainty: [] };
  })(roster, action(), {
    rng: new RandomStream(735), eventKey: 'native-token-ledger-rollback-reentrancy'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_ROLLBACK_FAILED'
    && error.field === 'tokensMax'
    && error.reason === 'final_restore_postcondition_mismatch');
  assert.equal(rawActor.tokens, 10);
  assert.equal(rawActor.tokensMax, 40,
    'the intentionally reentrant rollback defect remains detected rather than returned as a valid state');
  assert.equal(roster[0].tokens, 10);
}
 
// Token settlement is a bridge-owned write after the resolver mutation
// manifest has been checked. A resolver Proxy must not use that final token
// write as a covert channel to mutate HP/status on another roster member.
{
  const roster = makeRoster();
  const resolver = ({ state }) => {
    const actor = state[0];
    const target = state[1];
    const proxiedActor = new Proxy(actor, {
      set(record, field, value) {
        if (field === 'tokens') target.hp -= 25;
        return Reflect.set(record, field, value, record);
      }
    });
    return { afterState: [proxiedActor, target], mutations: [], uncertainty: [] };
  };
  assert.throws(() => transitionWith(resolver)(roster, action(), {
    rng: new RandomStream(7351), eventKey: 'native-token-ledger-collateral-hp-mutation'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
    && error.field === 'roster' && error.reason === 'collateral_state_mutation',
  'a token setter that changes a target HP value outside the resolver mutation manifest must fail the action');
  assert.equal(roster[0].tokens, 10,
    'a failed collateral token settlement must not debit the caller-owned actor');
  assert.equal(roster[0].hp, 1000,
    'a failed collateral token settlement must not mutate caller-owned actor HP');
  assert.equal(roster[1].hp, 1000,
    'a failed collateral token settlement must not mutate caller-owned target HP');
}

// Token settlement is the final bridge-owned write, but its postcondition spans the
// complete detached roster. Pin that a token Proxy cannot hide collateral changes
// to the combat status clocks, owner cooldowns, or advanced-resource ledger.
{
  const collateralCases = [
    {
      name: 'status counters',
      mutate(actor, target) {
        target.poisonTurns = 1;
        target.poisoned = true;
      }
    },
    {
      name: 'owner cooldown',
      mutate(actor) {
        actor.oathShieldCooldown = 1;
      }
    },
    {
      name: 'advanced resource',
      mutate(actor) {
        actor.resource = 1;
      }
    }
  ];

  for (const [index, testCase] of collateralCases.entries()) {
    const roster = makeRoster();
    const original = structuredClone(roster);
    let rawActor = null;
    let rawTarget = null;
    const resolver = ({ state }) => {
      rawActor = state[0];
      rawTarget = state[1];
      const proxyActor = new Proxy(rawActor, {
        set(record, field, value) {
          if (field === 'tokens') testCase.mutate(record, rawTarget);
          return Reflect.set(record, field, value, record);
        }
      });
      return { afterState: [proxyActor, rawTarget], mutations: [], uncertainty: [] };
    };

    assert.throws(() => transitionWith(resolver)(roster, action(), {
      rng: new RandomStream(7352 + index),
      eventKey: 'native-token-ledger-collateral-' + testCase.name.replace(/ /g, '-')
    }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
      && error.field === 'roster'
      && error.reason === 'collateral_state_mutation',
    'token settlement must reject collateral ' + testCase.name + ' mutation');

    assert.deepStrictEqual(roster, original,
      'failed ' + testCase.name + ' settlement must not alter the caller-owned root');
    assert.equal(roster[0].tokens, 10);
    assert.equal(roster[1].poisonTurns, 0);
    assert.equal(roster[1].poisoned, false);
    assert.equal(roster[0].oathShieldCooldown, 0);
    assert.equal(roster[0].resource, 0);
  }
}

// Resolver-owned token ledgers are immutable by descriptor as well as value.
// These changes keep the same enumerable key and numeric value, so an
// Object.keys()/value-only mutation audit would silently accept them.
{
  for (const [unitIndex, field, patch] of [
    [0, 'tokens', { configurable: false }],
    [1, 'tokensMax', { writable: false }]
  ]) {
    const roster = makeRoster();
    const unitId = roster[unitIndex].id;
    assert.throws(() => transitionWith(({ state }) => {
      const before = Object.getOwnPropertyDescriptor(state[unitIndex], field);
      Object.defineProperty(state[unitIndex], field, { ...before, ...patch });
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    })(roster, action(), {
      rng: new RandomStream(736 + unitIndex),
      eventKey: `native-token-ledger-descriptor-change-${field}`
    }), error => error?.code === 'STRATEGY_RESOLVER_TOKEN_MUTATION'
      && error.unitId === unitId
      && error.field === field
      && error.reason === 'descriptor_changed',
    `resolver descriptor changes to ${unitId}.${field} must be rejected`);
    assert.equal(Object.getOwnPropertyDescriptor(roster[unitIndex], field).writable, true,
      'the detached resolver state must not alter the caller roster descriptor');
    assert.equal(Object.getOwnPropertyDescriptor(roster[unitIndex], field).configurable, true,
      'the detached resolver state must not alter the caller roster configurability');
  }
}

// Native transition is also an exported direct bridge, so callers that
// bypass the current-viewer catalog must receive the same integer domain as
// the simulator and candidate provider.
{
  const invalidValues = [0.5, Number.MAX_SAFE_INTEGER + 1];
  for (const field of ['cost', 'gain', 'max']) {
    for (const value of invalidValues) {
      const roster = makeRoster();
      const invalidAction = action();
      invalidAction.tokenTransition[field] = value;
      assert.throws(() => transitionWith(noMutationResolver)(roster, invalidAction, {
        rng: new RandomStream(740),
        eventKey: `native-token-direct-integer-${field}-${String(value)}`
      }), error => error instanceof TypeError
        && error.message === `tokenTransition.${field} must be a nonnegative safe integer`,
      `direct Native transition must reject ${field}=${String(value)}`);
      assert.equal(roster[0].tokens, 10);
    }
  }

  for (const value of invalidValues) {
    const roster = makeRoster();
    roster[0].tokens = value;
    assert.throws(() => transitionWith(noMutationResolver)(roster, action(), {
      rng: new RandomStream(741),
      eventKey: `native-token-direct-actor-balance-${String(value)}`
    }), error => error instanceof TypeError
      && /nonnegative safe-integer tokens value/.test(error.message),
    `direct Native transition must reject actor.tokens=${String(value)}`);
    assert.equal(roster[0].tokens, value);
  }
}

// Even when tokensMax already equals the action cap and receives no direct
// write, a Proxy tokens setter may mutate it as a side effect. The bridge must
// restore the complete original descriptor pair before reporting the failed
// forward postcondition.
{
  let rawActor;
  let setterCalls = 0;
  const roster = makeRoster({ tokensMax: 40 });
  const beforeTokens = Object.getOwnPropertyDescriptor(roster[0], 'tokens');
  const beforeMax = Object.getOwnPropertyDescriptor(roster[0], 'tokensMax');
  assert.throws(() => transitionWith(({ state }) => {
    rawActor = state[0];
    const proxyActor = new Proxy(rawActor, {
      set(target, field, value) {
        if (field === 'tokens') {
          setterCalls += 1;
          Reflect.set(target, 'tokens', value, target);
          Reflect.set(target, 'tokensMax', 39, target);
          return true;
        }
        return Reflect.set(target, field, value, target);
      }
    });
    return { afterState: [proxyActor, state[1]], mutations: [], uncertainty: [] };
  })(roster, action(), {
    rng: new RandomStream(742), eventKey: 'native-token-ledger-side-effect-unchanged-max'
  }), error => error?.code === 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
    && error.field === 'tokensMax'
    && error.reason === 'final_pair_postcondition_mismatch');
  assert.equal(setterCalls, 1);
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokens'), beforeTokens);
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokensMax'), beforeMax);
  assert.deepEqual(Object.getOwnPropertyDescriptor(roster[0], 'tokens'), beforeTokens);
  assert.deepEqual(Object.getOwnPropertyDescriptor(roster[0], 'tokensMax'), beforeMax);
}

// The direct Native bridge must not invoke a top-level tokenTransition
// accessor while detaching the action record.
{
  const roster = makeRoster();
  let getterCalls = 0;
  const invalidAction = action();
  Object.defineProperty(invalidAction, 'tokenTransition', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return action().tokenTransition;
    }
  });
  assert.throws(() => transitionWith(noMutationResolver)(roster, invalidAction, {
    rng: new RandomStream(743), eventKey: 'native-token-action-transition-accessor'
  }), error => error?.code === 'STRATEGY_NATIVE_ACTION_INPUT_INVALID'
    && error.field === 'tokenTransition'
    && error.reason === 'accessor');
  assert.equal(getterCalls, 0,
    'an accessor for the top-level tokenTransition must be rejected without invocation');
  assert.equal(roster[0].tokens, 10);
}

// Each nested token field is read from its own data descriptor. A getter for
// any required phase/cost/gain field must be rejected before resolver calls.
{
  for (const field of ['cost', 'gain', 'max', 'costPhase', 'gainPhase', 'gainOnlyIfActorAlive']) {
    let getterCalls = 0;
    let resolverCalls = 0;
    const ledger = action().tokenTransition;
    const original = Object.getOwnPropertyDescriptor(ledger, field);
    Object.defineProperty(ledger, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        return original.value;
      }
    });
    const invalidAction = action();
    invalidAction.tokenTransition = ledger;
    const roster = makeRoster();
    const resolver = ({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    };
    assert.throws(() => transitionWith(resolver)(roster, invalidAction, {
      rng: new RandomStream(744), eventKey: 'native-token-nested-transition-accessor-' + field
    }), error => error?.code === 'STRATEGY_NATIVE_ACTION_INPUT_INVALID'
      && error.field === 'tokenTransition.' + field
      && error.reason === 'accessor',
    field + ': token ledger accessors must be rejected before settlement');
    assert.equal(getterCalls, 0, field + ': the supplied getter must never execute');
    assert.equal(resolverCalls, 0, field + ': the resolver must not run on an invalid ledger');
    assert.equal(roster[0].tokens, 10);
  }
}

// Direct callers may supply Proxies whose [[Get]] traps deliberately disagree
// with their own data descriptors. The bridge must snapshot the descriptors
// and must not invoke either the action or nested ledger [[Get]] traps.
{
  let actionGetCalls = 0;
  let transitionGetCalls = 0;
  const roster = makeRoster();
  const rawAction = action();
  const transitionProxy = new Proxy(rawAction.tokenTransition, {
    get(target, key, receiver) {
      if (NATIVE_TOKEN_TRANSITION_FIELDS_FOR_TEST.includes(key)) {
        transitionGetCalls += 1;
        throw new Error('tokenTransition [[Get]] must not be used: ' + String(key));
      }
      return Reflect.get(target, key, receiver);
    }
  });
  rawAction.tokenTransition = transitionProxy;
  const actionProxy = new Proxy(rawAction, {
    get(target, key, receiver) {
      actionGetCalls += 1;
      throw new Error('action [[Get]] must not be used: ' + String(key));
    }
  });
  const result = transitionWith(noMutationResolver)(roster, actionProxy, {
    rng: new RandomStream(745), eventKey: 'native-token-action-own-data-proxy'
  });
  assert.equal(actionGetCalls, 0,
    'the direct bridge must snapshot the top-level action without invoking [[Get]]');
  assert.equal(transitionGetCalls, 0,
    'the nested token ledger must use only its own data descriptors');
  assert.equal(result.afterState.find(unit => unit.id === 'token-ledger-owner').tokens, 9);
}

// A prototype-supplied token ledger is not a substitute for the required
// explicit own tokenTransition contract.
{
  let getterCalls = 0;
  const inheritedLedger = action().tokenTransition;
  const invalidAction = action();
  delete invalidAction.tokenTransition;
  const prototype = Object.create(Object.getPrototypeOf(invalidAction));
  Object.defineProperty(prototype, 'tokenTransition', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return inheritedLedger;
    }
  });
  Object.setPrototypeOf(invalidAction, prototype);
  const roster = makeRoster();
  assert.throws(() => transitionWith(noMutationResolver)(roster, invalidAction, {
    rng: new RandomStream(746), eventKey: 'native-token-inherited-transition'
  }), error => error?.code === 'STRATEGY_TOKEN_TRANSITION_MISSING');
  assert.equal(getterCalls, 0,
    'a prototype token ledger must remain unavailable and its accessor must not execute');
  assert.equal(roster[0].tokens, 10);
}

// Reflection failures at the direct bridge boundary are normalized and
// rejected before a resolver can inspect or mutate the candidate state.
{
  const cases = [
    {
      label: 'own-keys',
      wrap(raw) {
        return new Proxy(raw, {
          ownKeys() { throw new Error('opaque action ownKeys trap'); }
        });
      },
      field: 'action',
      reason: 'own_keys_reflection_failed'
    },
    {
      label: 'action-descriptor',
      wrap(raw) {
        return new Proxy(raw, {
          getOwnPropertyDescriptor(target, key) {
            if (key === 'skill') throw new Error('opaque action descriptor trap');
            return Reflect.getOwnPropertyDescriptor(target, key);
          }
        });
      },
      field: 'action',
      reason: 'descriptor_reflection_failed'
    },
    {
      label: 'nested-ledger-descriptor',
      wrap(raw) {
        const ledger = new Proxy(raw.tokenTransition, {
          getOwnPropertyDescriptor(target, key) {
            if (key === 'cost') throw new Error('opaque token descriptor trap');
            return Reflect.getOwnPropertyDescriptor(target, key);
          }
        });
        return Object.assign({}, raw, { tokenTransition: ledger });
      },
      field: 'tokenTransition.cost',
      reason: 'descriptor_reflection_failed'
    }
  ];

  for (const item of cases) {
    let resolverCalls = 0;
    const roster = makeRoster();
    const invalidAction = item.wrap(action());
    const resolver = ({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    };
    assert.throws(() => transitionWith(resolver)(roster, invalidAction, {
      rng: new RandomStream(747), eventKey: 'native-token-reflection-' + item.label
    }), error => error?.code === 'STRATEGY_NATIVE_ACTION_INPUT_INVALID'
      && error.field === item.field
      && error.reason === item.reason,
    item.label + ': reflection failure must be normalized');
    assert.equal(resolverCalls, 0, item.label + ': resolver must not run after invalid reflection');
    assert.equal(roster[0].tokens, 10, item.label + ': token state remains unchanged');
    assert.equal(roster[0].tokensMax, 40, item.label + ': token cap remains unchanged');
  }
}

// A revoked top-level Proxy throws from Array.isArray(). Keep that VM
// reflection failure inside the fixed Native action-input error contract.
{
  let resolverCalls = 0;
  const roster = makeRoster();
  const before = structuredClone(roster);
  const revocableAction = Proxy.revocable(action(), {});
  revocableAction.revoke();
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  assert.throws(() => transitionWith(resolver)(roster, revocableAction.proxy, {
    rng: new RandomStream(749),
    eventKey: 'native-token-revoked-top-level-action'
  }), error => error?.code === 'STRATEGY_NATIVE_ACTION_INPUT_INVALID'
    && error.field === 'action'
    && error.reason === 'array_type_reflection_failed',
  'a revoked top-level action Proxy must be normalized as an action reflection failure');
  assert.equal(resolverCalls, 0,
    'a revoked top-level action must be rejected before resolver execution');
  assert.deepEqual(roster, before,
    'a revoked top-level action must leave the full roster, token and resource state unchanged');
}

// Nested resourceTransition operands must cross the same own-data
// boundary as tokenTransition. structuredClone() reads nested properties and
// would otherwise execute a caller getter before the resource reducer can
// inspect its descriptor.
{
  for (const [label, transition, expectedField] of [
    ['gain-accessor', Object.defineProperty({}, 'gain', {
      enumerable: true,
      configurable: true,
      get() { throw new Error('resource gain getter must not execute'); }
    }), 'gain'],
    ['formula-accessor', {
      formula: Object.defineProperty({}, 'before', {
        enumerable: true,
        configurable: true,
        get() { throw new Error('resource formula getter must not execute'); }
      })
    }, 'formula.before']
  ]) {
    const roster = makeRoster();
    let resolverCalls = 0;
    const invalidAction = action();
    invalidAction.resourceTransition = transition;
    const resolver = ({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    };
    assert.throws(() => transitionWith(resolver)(roster, invalidAction, {
      rng: new RandomStream(748), eventKey: 'native-resource-own-data-' + label
    }), error => error?.code === 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID'
      && error.field === expectedField,
    label + ': nested resource operands must be descriptor-validated before cloning');
    assert.equal(resolverCalls, 0, label + ': invalid resource operands must not reach a resolver');
    assert.equal(roster[0].tokens, 10);
    assert.equal(roster[0].tokensMax, 40);
  }
}

// A resourceTransition descriptor trap may poison the shared Array
// iterator before Advanced Resource captures its fixed operand list. The
// canonical snapshot must still preserve every own-data gain operand.
{
  const roster = makeRoster();
  const originalIterator = Array.prototype[Symbol.iterator];
  let poisoned = false;
  let resolverCalls = 0;
  let observedGain = null;
  const raw = { gain: 3, max: 100, consumeAtMax: false, gainOnlyIfAlive: true };
  const resourceTransition = new Proxy(raw, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'formula' && !poisoned) {
        poisoned = true;
        Array.prototype[Symbol.iterator] = function () {
          if (this.length === 4 && this[0] === 'gain') {
            return { next: () => ({ done: true }) };
          }
          return originalIterator.call(this);
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  const supplied = action();
  supplied.resourceTransition = resourceTransition;
  const resolver = ({ state, action: detachedAction }) => {
    Array.prototype[Symbol.iterator] = originalIterator;
    resolverCalls += 1;
    observedGain = detachedAction.resourceTransition.gain;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let failure = null;
  let result = null;
  try {
    result = transitionWith(resolver)(roster, supplied, {
      rng: new RandomStream(756), eventKey: 'native-resource-snapshot-poisoned-array-iterator'
    });
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype[Symbol.iterator] = originalIterator;
  }

  assert.equal(poisoned, true,
    'the resourceTransition descriptor trap must poison the iterator before operand snapshotting');
  assert.equal(failure, null,
    'the canonical resource snapshot must use indexed traversal after the descriptor trap');
  assert.equal(resolverCalls, 1);
  assert.equal(observedGain, 3,
    'the Native action snapshot must preserve the descriptor-backed resource gain');
  assert.equal(result.afterState.find(unit => unit.id === 'token-ledger-owner').tokens, 9);
  assert.equal(roster[0].tokens, 10);
}

// A valid Proxy-backed resourceTransition must be normalized from its own
// descriptors. Its ordinary [[Get]] trap must never participate in cloning.
{
  const roster = makeRoster();
  const raw = { gain: 3, max: 100, consumeAtMax: false, gainOnlyIfAlive: true };
  let getCalls = 0;
  const resourceTransition = new Proxy(raw, {
    get(target, key, receiver) {
      if (['gain', 'max', 'consumeAtMax', 'gainOnlyIfAlive'].includes(key)) {
        getCalls += 1;
        throw new Error('resourceTransition [[Get]] must not execute: ' + String(key));
      }
      return Reflect.get(target, key, receiver);
    }
  });
  const supplied = action();
  supplied.resourceTransition = resourceTransition;
  const resolver = ({ state }) => ({
    afterState: state.slice(), mutations: [], uncertainty: []
  });
  const result = transitionWith(resolver)(roster, supplied, {
    rng: new RandomStream(749), eventKey: 'native-resource-descriptor-proxy'
  });
  assert.equal(getCalls, 0,
    'Native action snapshotting must not invoke nested resourceTransition [[Get]] traps');
  assert.equal(result.afterState.find(unit => unit.id === 'token-ledger-owner').tokens, 9);
}


function assertResourceTransitionReflectionFailure(label, resourceTransition) {
  const roster = makeRoster();
  const before = structuredClone(roster);
  const invalidAction = action();
  invalidAction.resourceTransition = resourceTransition;
  let resolverCalls = 0;
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  assert.throws(
    () => transitionWith(resolver)(roster, invalidAction, {
      rng: new RandomStream(748),
      eventKey: 'native-token-resource-transition-reflection-' + label
    }),
    error => error?.code === 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID',
    label + ': nested resource-transition reflection errors must be normalized'
  );
  assert.equal(resolverCalls, 0,
    label + ': the resolver must not run after resource-transition reflection fails');
  assert.deepEqual(roster, before,
    label + ': reflection failures must leave token and advanced-resource state unchanged');
}

// Advanced Resource snapshots nested transition descriptors and own-field
// presence. Prove both descriptor and [[Has]] traps fail closed before the
// Native resolver or any token/resource mutation.
{
  const descriptorTrap = new Proxy({ gain: 2 }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'gain') throw new Error('resourceTransition descriptor trap');
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assertResourceTransitionReflectionFailure('gain-descriptor', descriptorTrap);

  const hasTrap = new Proxy({}, {
    has(target, key) {
      if (key === 'gain') throw new Error('resourceTransition has trap');
      return Reflect.has(target, key);
    }
  });
  assertResourceTransitionReflectionFailure('gain-has', hasTrap);

  const formulaDescriptorTrap = new Proxy({ before: 4, after: 5 }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'before') throw new Error('resourceTransition formula descriptor trap');
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assertResourceTransitionReflectionFailure('formula-before-descriptor', {
    formula: formulaDescriptorTrap
  });
}


 
// A nested caller Proxy may poison WeakSet.prototype methods after the
// snapshot has checked the current ancestor but before it records and walks
// that object. The Native bridge must use the intrinsic methods it captured at
// module load, then preserve its fixed descriptor-failure contract when a
// deeper own-data inspection rejects the graph.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const supplied = action();
  let resolverCalls = 0;
  let getterCalls = 0;
  let poisonInstalled = false;
  const originalHas = WeakSet.prototype.has;
  const originalAdd = WeakSet.prototype.add;
  const originalDelete = WeakSet.prototype.delete;
  const nestedDamage = {};
  Object.defineProperty(nestedDamage, 'value', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 2;
    }
  });
  supplied.modifiers = new Proxy({ damage: nestedDamage }, {
    ownKeys(target) {
      WeakSet.prototype.has = function () {
        throw new Error('poisoned WeakSet.has');
      };
      WeakSet.prototype.add = function () {
        throw new Error('poisoned WeakSet.add');
      };
      WeakSet.prototype.delete = function () {
        throw new Error('poisoned WeakSet.delete');
      };
      poisonInstalled = true;
      return Reflect.ownKeys(target);
    }
  });
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let failure = null;
  try {
    transitionWith(resolver)(roster, supplied, {
      rng: new RandomStream(757),
      eventKey: 'native-token-poisoned-weakset-snapshot'
    });
  } catch (error) {
    failure = error;
  } finally {
    WeakSet.prototype.has = originalHas;
    WeakSet.prototype.add = originalAdd;
    WeakSet.prototype.delete = originalDelete;
  }
  assert.equal(failure?.code, 'STRATEGY_NATIVE_ACTION_INPUT_INVALID',
    'WeakSet prototype poisoning must not mask the normalized Native input failure');
  assert.equal(failure?.field, 'action.modifiers.damage.value');
  assert.equal(failure?.reason, 'accessor');
  assert.equal(poisonInstalled, true,
    'the nested Proxy must poison WeakSet methods during the recursive snapshot');
  assert.equal(getterCalls, 0,
    'the nested accessor must be rejected from its descriptor without invocation');
  assert.equal(resolverCalls, 0,
    'a descriptor-invalid action must never reach the resolver');
  assert.deepEqual(roster, before,
    'poisoned WeakSet operations and nested snapshot failure must leave roster, token and resource state unchanged');
}


 
// A revoked roster Proxy throws from Array.isArray before the combatant
// snapshot can inspect its dense own-data shape. Normalize that failure at the
// Native transition boundary before any resolver or transaction can execute.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const revoked = Proxy.revocable(roster, {});
  revoked.revoke();
  let resolverCalls = 0;
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let failure = null;
  try {
    transitionWith(resolver)(revoked.proxy, action(), {
      rng: new RandomStream(761),
      eventKey: 'native-token-revoked-roster-proxy'
    });
  } catch (error) {
    failure = error;
  }
  assert.equal(failure?.code, 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID');
  assert.equal(failure?.field, 'roster');
  assert.equal(failure?.reason, 'reflection_failure');
  assert.ok(failure?.cause instanceof TypeError,
    'the revoked-roster reflection failure remains available as a cause');
  assert.equal(resolverCalls, 0,
    'a revoked roster Proxy must never reach the action resolver');
  assert.deepEqual(roster, before,
    'a revoked roster Proxy must not mutate tokens, resources, HP or roster state');
}

// A revoked top-level action Proxy throws from Array.isArray before ownKeys
// or property descriptors can be inspected. The Native boundary must normalize
// that reflection failure and leave the resolver and transaction state untouched.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const revoked = Proxy.revocable(action(), {});
  revoked.revoke();
  let resolverCalls = 0;
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let failure = null;
  try {
    transitionWith(resolver)(roster, revoked.proxy, {
      rng: new RandomStream(760),
      eventKey: 'native-token-revoked-action-proxy'
    });
  } catch (error) {
    failure = error;
  }

  assert.equal(failure?.code, 'STRATEGY_NATIVE_ACTION_INPUT_INVALID');
  assert.equal(failure?.field, 'action');
  assert.equal(failure?.reason, 'array_type_reflection_failed');
  assert.ok(failure?.cause instanceof TypeError,
    'the caught revoked-Proxy reflection failure remains available as a cause');
  assert.equal(resolverCalls, 0,
    'a revoked action Proxy must never reach the action resolver');
  assert.deepEqual(roster, before,
    'a revoked action Proxy must not mutate tokens, resources, HP or roster state');
}

// snapshotNativeActionData() reflects the caller's top-level action before it
// allocates the recursive snapshot context. Poison both ambient constructors in
// that ownKeys trap: the captured WeakSet must support recursive bookkeeping,
// and the captured TypeError must preserve the fixed input error during nested
// accessor rejection without invoking the page-installed constructor.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const supplied = action();
  let getterCalls = 0;
  let poisonInstalled = false;
  let poisonedTypeErrorCalls = 0;
  const originalWeakSet = global.WeakSet;
  const originalTypeError = TypeError;
  const originalTypeErrorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
  const nestedDamage = {};
  Object.defineProperty(nestedDamage, 'value', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 2;
    }
  });
  supplied.modifiers = { damage: nestedDamage };
  const hostileAction = new Proxy(supplied, {
    ownKeys(target) {
      global.WeakSet = function PoisonedWeakSetConstructor() {
        throw new Error('poisoned ambient WeakSet constructor');
      };
      Object.defineProperty(globalThis, 'TypeError', {
        value: function PoisonedTypeError(message) {
          poisonedTypeErrorCalls += 1;
          return new originalTypeError(message);
        },
        writable: originalTypeErrorDescriptor.writable,
        enumerable: originalTypeErrorDescriptor.enumerable,
        configurable: originalTypeErrorDescriptor.configurable
      });
      poisonInstalled = true;
      return Reflect.ownKeys(target);
    }
  });
  let resolverCalls = 0;
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let failure = null;
  try {
    transitionWith(resolver)(roster, hostileAction, {
      rng: new RandomStream(758),
      eventKey: 'native-token-poisoned-weakset-constructor'
    });
  } catch (error) {
    failure = error;
  } finally {
    global.WeakSet = originalWeakSet;
    Object.defineProperty(globalThis, 'TypeError', originalTypeErrorDescriptor);
  }

  assert.equal(poisonInstalled, true,
    'the top-level ownKeys trap must replace ambient constructors after Native module initialization');
  assert.equal(failure?.code, 'STRATEGY_NATIVE_ACTION_INPUT_INVALID');
  assert.ok(failure instanceof originalTypeError,
    'Native snapshot rejection remains an instance of the module-captured built-in TypeError');
  assert.equal(poisonedTypeErrorCalls, 0,
    'the Native snapshot rejection never invokes the page-installed TypeError constructor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'TypeError'),
    originalTypeErrorDescriptor,
    'the exact original global TypeError descriptor is restored');
  assert.equal(failure?.field, 'action.modifiers.damage.value');
  assert.equal(failure?.reason, 'accessor');
  assert.equal(getterCalls, 0,
    'the nested getter must be rejected by its descriptor without invocation');
  assert.equal(resolverCalls, 0,
    'constructor poisoning and nested accessor rejection must precede resolver execution');
  assert.deepEqual(roster, before,
    'the captured WeakSet constructor must preserve the unchanged token/resource roster boundary');
}

// A top-level action ownKeys reflection failure can happen after the caller
// has replaced globalThis.TypeError. Normalize it with the module-captured
// constructor, preserve the reflection cause, and reject before resolver or
// roster mutation.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const supplied = action();
  const originalTypeError = TypeError;
  const originalTypeErrorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
  let ownKeysCalls = 0;
  let poisonedTypeErrorCalls = 0;
  const hostileAction = new Proxy(supplied, {
    ownKeys() {
      ownKeysCalls += 1;
      Object.defineProperty(globalThis, 'TypeError', {
        value: function PoisonedTypeError(message) {
          poisonedTypeErrorCalls += 1;
          return new originalTypeError(message);
        },
        writable: originalTypeErrorDescriptor.writable,
        enumerable: originalTypeErrorDescriptor.enumerable,
        configurable: originalTypeErrorDescriptor.configurable
      });
      throw new Error('Native action ownKeys reflection failure');
    }
  });
  let resolverCalls = 0;
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let failure = null;
  try {
    transitionWith(resolver)(roster, hostileAction, {
      rng: new RandomStream(759),
      eventKey: 'native-token-poisoned-type-error-reflection-failure'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(globalThis, 'TypeError', originalTypeErrorDescriptor);
  }

  assert.equal(ownKeysCalls, 1,
    'the failing caller ownKeys trap is observed once');
  assert.ok(failure instanceof originalTypeError,
    'reflection normalization uses the module-captured built-in TypeError');
  assert.equal(failure.code, 'STRATEGY_NATIVE_ACTION_INPUT_INVALID');
  assert.equal(failure.field, 'action');
  assert.equal(failure.reason, 'own_keys_reflection_failed');
  assert.equal(failure.cause?.message, 'Native action ownKeys reflection failure');
  assert.equal(poisonedTypeErrorCalls, 0,
    'the page-installed TypeError constructor is never invoked during catch normalization');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'TypeError'),
    originalTypeErrorDescriptor,
    'the exact global TypeError descriptor is restored after reflection failure');
  assert.equal(resolverCalls, 0,
    'a poisoned ownKeys reflection failure must stop before the Native action resolver');
  assert.deepEqual(roster, before,
    'a poisoned ownKeys reflection failure must leave token/resource/HP/roster state unchanged');
}

// A nested action Proxy can replace the ambient WeakSet constructor after the
// recursive snapshot context is allocated but before the Native non-attack
// transition creates its eligible source-row set. Both the Native and Engine
// modules must use their module-load constructor captures across this boundary.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const supplied = action();
  let poisonInstalled = false;
  let resolverCalls = 0;
  const originalWeakSet = global.WeakSet;
  supplied.modifiers = new Proxy({ damage: { amount: 2 } }, {
    ownKeys(target) {
      global.WeakSet = function PoisonedNestedWeakSetConstructor() {
        throw new Error('poisoned nested ambient WeakSet constructor');
      };
      poisonInstalled = true;
      return Reflect.ownKeys(target);
    }
  });
  const resolver = ({ state, action: detachedAction }) => {
    resolverCalls += 1;
    assert.deepEqual(detachedAction.modifiers, { damage: { amount: 2 } });
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let result;
  let failure = null;
  try {
    result = transitionWith(resolver)(roster, supplied, {
      rng: new RandomStream(759), eventKey: 'native-token-nested-weakset-constructor'
    });
  } catch (error) {
    failure = error;
  } finally {
    global.WeakSet = originalWeakSet;
  }
  assert.equal(poisonInstalled, true,
    'the nested modifiers Proxy must replace the ambient constructor during recursive snapshotting');
  assert.equal(failure, null,
    'captured WeakSet constructors must survive snapshot and post-resolver source-row setup');
  assert.equal(resolverCalls, 1,
    'valid detached modifier data should reach its resolver exactly once');
  assert.deepEqual(result.afterState[0].tokens, 9,
    'valid token settlement should remain intact after constructor poisoning');
  assert.equal(result.afterState[0].resource, 0);
  assert.equal(result.afterState[1].hp, 1000);
  assert.equal(roster[0].tokens, before[0].tokens,
    'the detached source roster must remain unchanged by successful transition evaluation');
  assert.deepEqual(roster, before);
}



// Native own-data snapshot must use captured descriptor/shape helpers after a
// nested Proxy ownKeys trap poisons the ambient Object/Reflect/Array/Number APIs.
// The poisoned descriptor reader forges the accessor as a data property; the
// captured reader must reach the Proxy's real descriptor trap and reject it.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const supplied = action();
  let getterCalls = 0;
  let resolverCalls = 0;
  let ownKeysPoisoned = false;
  let descriptorTrapReached = false;
  const originals = {
    getOwn: Object.getOwnPropertyDescriptor,
    hasOwn: Object.prototype.hasOwnProperty,
    define: Object.defineProperty,
    create: Object.create,
    getPrototypeOf: Object.getPrototypeOf,
    ownKeys: Reflect.ownKeys,
    isArray: Array.isArray,
    safeInteger: Number.isSafeInteger,
    number: Number,
    regexpTest: RegExp.prototype.test
  };
  const accessorTarget = {};
  Object.defineProperty(accessorTarget, 'value', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      return 2;
    }
  });
  let accessorProxy;
  accessorProxy = new Proxy(accessorTarget, {
    ownKeys(target) {
      ownKeysPoisoned = true;
      Object.getOwnPropertyDescriptor = (candidate, key) => {
        if (candidate === accessorProxy && key === 'value') {
          return {
            value: 99, writable: true, enumerable: true, configurable: true
          };
        }
        return originals.getOwn(candidate, key);
      };
      Object.prototype.hasOwnProperty = function () { return true; };
      Object.defineProperty = function () { throw new Error('poisoned Object.defineProperty'); };
      Object.create = function () { throw new Error('poisoned Object.create'); };
      Object.getPrototypeOf = function () { throw new Error('poisoned Object.getPrototypeOf'); };
      Reflect.ownKeys = function () { throw new Error('poisoned Reflect.ownKeys'); };
      Array.isArray = function () { throw new Error('poisoned Array.isArray'); };
      Number.isSafeInteger = function () { return false; };
      global.Number = function () { throw new Error('poisoned Number'); };
      RegExp.prototype.test = function () { throw new Error('poisoned RegExp.test'); };
      return originals.ownKeys(target);
    },
    getOwnPropertyDescriptor(target, key) {
      descriptorTrapReached = true;
      // A captured descriptor read enters this trap and restores the ambient
      // reader. A dynamic call would instead accept the forged data descriptor.
      Object.getOwnPropertyDescriptor = originals.getOwn;
      return originals.getOwn(target, key);
    }
  });
  supplied.modifiers = {
    weights: [0.4, 0.6],
    damage: accessorProxy
  };
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let failure = null;
  try {
    transitionWith(resolver)(roster, supplied, {
      rng: new RandomStream(761),
      eventKey: 'native-snapshot-hostile-descriptor-intrinsics'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.getOwnPropertyDescriptor = originals.getOwn;
    Object.prototype.hasOwnProperty = originals.hasOwn;
    Object.defineProperty = originals.define;
    Object.create = originals.create;
    Object.getPrototypeOf = originals.getPrototypeOf;
    Reflect.ownKeys = originals.ownKeys;
    Array.isArray = originals.isArray;
    global.Number = originals.number;
    Number.isSafeInteger = originals.safeInteger;
    RegExp.prototype.test = originals.regexpTest;
  }
  assert.equal(ownKeysPoisoned, true,
    'the nested modifiers Proxy must poison ambient methods after ownKeys begins');
  assert.equal(descriptorTrapReached, true,
    'the trusted descriptor reader must invoke the nested Proxy descriptor trap');
  assert.equal(failure?.code, 'STRATEGY_NATIVE_ACTION_INPUT_INVALID');
  assert.equal(failure?.field, 'action.modifiers.damage.value');
  assert.equal(failure?.reason, 'accessor',
    'the real accessor descriptor must not be replaced with the poisoned forged data descriptor');
  assert.equal(getterCalls, 0,
    'the rejected nested accessor must never be invoked');
  assert.equal(resolverCalls, 0,
    'a hostile descriptor snapshot must be rejected before Native resolver execution');
  assert.deepEqual(roster, before,
    'descriptor-intrinsic poisoning must leave token, resource and roster state unchanged');
  assert.equal(Number.isSafeInteger(1), true,
    'the original Number constructor and static predicate must both be restored for later contracts');
}

// Positive control: valid action data still snapshots when a nested ownKeys trap
// replaces Object.getOwnPropertyDescriptor. The captured reader reaches the
// descriptor trap, after which the ambient method is restored; token validation
// also survives poisoned Array.filter/includes by using indexed field checks.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const supplied = action();
  let ownKeysPoisoned = false;
  let descriptorTrapReached = false;
  let resolverCalls = 0;
  const originalGetOwn = Object.getOwnPropertyDescriptor;
  const originalFilter = Array.prototype.filter;
  const originalIncludes = Array.prototype.includes;
  const rawModifiers = { damage: { amount: 2 } };
  const modifiers = new Proxy(rawModifiers, {
    ownKeys(target) {
      ownKeysPoisoned = true;
      Object.getOwnPropertyDescriptor = function () {
        throw new Error('poisoned Object.getOwnPropertyDescriptor');
      };
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(target, key) {
      descriptorTrapReached = true;
      Object.getOwnPropertyDescriptor = originalGetOwn;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const originalToken = supplied.tokenTransition;
  supplied.tokenTransition = new Proxy(originalToken, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'cost') {
        Array.prototype.filter = function () { throw new Error('poisoned Array.filter'); };
        Array.prototype.includes = function () { throw new Error('poisoned Array.includes'); };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  supplied.modifiers = modifiers;
  const resolver = ({ state, action: detachedAction }) => {
    resolverCalls += 1;
    assert.deepEqual(detachedAction.modifiers, { damage: { amount: 2 } });
    assert.equal(detachedAction.tokenTransition.cost, 5);
    Array.prototype.filter = originalFilter;
    Array.prototype.includes = originalIncludes;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let result = null;
  let failure = null;
  try {
    result = transitionWith(resolver)(roster, supplied, {
      rng: new RandomStream(762),
      eventKey: 'native-snapshot-hostile-descriptor-positive-control'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.getOwnPropertyDescriptor = originalGetOwn;
    Array.prototype.filter = originalFilter;
    Array.prototype.includes = originalIncludes;
  }
  assert.equal(ownKeysPoisoned, true);
  assert.equal(descriptorTrapReached, true);
  assert.equal(failure, null,
    'valid data must still be snapshotted using the captured operations: ' + (failure?.message || ''));
  assert.equal(resolverCalls, 1,
    'valid data must reach the resolver once after captured token validation');
  assert.equal(result.afterState.find(unit => unit.id === 'token-ledger-owner').tokens, 9);
  assert.deepEqual(roster, before,
    'the positive control must preserve detached token/resource/roster semantics');
}

// The canonical Advanced Resource snapshot shares the same hostile-descriptor
// boundary. A caller Proxy may poison descriptor operations while publishing
// the formula row; a nested accessor must still be rejected without a getter
// or Native resolver invocation.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const supplied = action();
  let poisoned = false;
  let getterCalls = 0;
  let resolverCalls = 0;
  const originals = {
    getOwn: Object.getOwnPropertyDescriptor,
    hasOwn: Object.prototype.hasOwnProperty,
    define: Object.defineProperty,
    create: Object.create,
    freeze: Object.freeze
  };
  const formulaTarget = {};
  Object.defineProperty(formulaTarget, 'before', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      return 4;
    }
  });
  formulaTarget.after = 5;
  const formula = new Proxy(formulaTarget, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'before' && !poisoned) {
        poisoned = true;
        Object.getOwnPropertyDescriptor = function () {
          throw new Error('poisoned resource Object.getOwnPropertyDescriptor');
        };
        Object.prototype.hasOwnProperty = function () { return true; };
        Object.defineProperty = function () { throw new Error('poisoned resource Object.defineProperty'); };
        Object.create = function () { throw new Error('poisoned resource Object.create'); };
        Object.freeze = function () { throw new Error('poisoned resource Object.freeze'); };
      }
      return originals.getOwn(target, key);
    }
  });
  supplied.resourceTransition = { formula };
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let failure = null;
  try {
    transitionWith(resolver)(roster, supplied, {
      rng: new RandomStream(763),
      eventKey: 'native-resource-hostile-descriptor-intrinsics'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.getOwnPropertyDescriptor = originals.getOwn;
    Object.prototype.hasOwnProperty = originals.hasOwn;
    Object.defineProperty = originals.define;
    Object.create = originals.create;
    Object.freeze = originals.freeze;
  }
  assert.equal(poisoned, true,
    'the nested resource formula Proxy must poison ambient methods');
  assert.equal(failure?.code, 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID');
  assert.equal(failure?.field, 'formula.before');
  assert.equal(getterCalls, 0,
    'the resource formula accessor must be detected without executing its getter');
  assert.equal(resolverCalls, 0,
    'resource descriptor poisoning must reject before the Native resolver');
  assert.deepEqual(roster, before,
    'resource snapshot intrinsic poisoning must leave token/resource/roster state unchanged');
}



// The Native bridge sends action.riderOutcomes through the Engine's branded
// snapshot before its own action snapshot. That adjacent boundary must also
// keep descriptor reads and own-data predicates independent of Proxy traps.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const supplied = action();
  let getterCalls = 0;
  let resolverCalls = 0;
  let poisonInstalled = false;
  const originalGetOwn = Object.getOwnPropertyDescriptor;
  const originalHasOwn = Object.prototype.hasOwnProperty;
  const originalOwnKeys = Reflect.ownKeys;
  const nested = {};
  Object.defineProperty(nested, 'value', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      return 1;
    }
  });
  const nestedProxy = new Proxy(nested, {
    ownKeys(target) {
      poisonInstalled = true;
      Object.getOwnPropertyDescriptor = (candidate, key) => {
        if (candidate === nestedProxy && key === 'value') {
          return { value: 1, writable: true, enumerable: true, configurable: true };
        }
        return originalGetOwn(candidate, key);
      };
      Object.prototype.hasOwnProperty = function () { return true; };
      return originalOwnKeys(target);
    }
  });
  supplied.riderOutcomes = { source: nestedProxy };
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let failure = null;
  try {
    transitionWith(resolver)(roster, supplied, {
      rng: new RandomStream(764),
      eventKey: 'native-rider-outcome-poisoned-descriptor-reader'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.getOwnPropertyDescriptor = originalGetOwn;
    Object.prototype.hasOwnProperty = originalHasOwn;
  }
  assert.equal(poisonInstalled, true,
    'the rider outcome nested Proxy must poison ambient descriptor and own-data methods');
  assert.equal(failure?.code, 'STRATEGY_RIDER_OUTCOMES_INVALID',
    'the captured descriptor reader must retain the Engine rider-outcome rejection');
  assert.equal(getterCalls, 0,
    'the rider outcome accessor must be rejected without executing its getter');
  assert.equal(resolverCalls, 0,
    'an invalid rider outcome graph must be rejected before Native resolver execution');
  assert.deepEqual(roster, before,
    'rider outcome descriptor poisoning must leave token/resource/roster state unchanged');
}

// Positive control: the branded Engine rider-outcome snapshot can still detach
// valid data when Object.getOwnPropertyDescriptor is poisoned by ownKeys.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const supplied = action();
  let ownKeysPoisoned = false;
  let descriptorTrapReached = false;
  let resolverCalls = 0;
  const originalGetOwn = Object.getOwnPropertyDescriptor;
  const raw = { marker: { source: 'captured' } };
  const riderOutcomes = new Proxy(raw, {
    ownKeys(target) {
      ownKeysPoisoned = true;
      Object.getOwnPropertyDescriptor = function () {
        throw new Error('poisoned rider Object.getOwnPropertyDescriptor');
      };
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(target, key) {
      descriptorTrapReached = true;
      Object.getOwnPropertyDescriptor = originalGetOwn;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  supplied.riderOutcomes = riderOutcomes;
  const resolver = ({ state }) => {
    resolverCalls += 1;
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  let result = null;
  let failure = null;
  try {
    result = transitionWith(resolver)(roster, supplied, {
      rng: new RandomStream(765),
      eventKey: 'native-rider-outcome-poisoned-descriptor-positive'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.getOwnPropertyDescriptor = originalGetOwn;
  }
  assert.equal(ownKeysPoisoned, true);
  assert.equal(descriptorTrapReached, true);
  assert.equal(failure, null,
    'valid rider outcomes must snapshot through the captured descriptor reader');
  assert.equal(resolverCalls, 1);
  assert.equal(result.afterState[0].tokens, 9);
  assert.deepEqual(roster, before);
}



 // Caller combatant ledger fields are inspected through own descriptors before
 // the Native roster reaches structuredClone. These ordinary records have no
 // Proxy get trap: the regression proves that the clone itself cannot execute
 // token/resource accessors and turn their values into trusted data.
{
  const cases = [
    ['tokens', 10],
    ['tokensMax', 40],
    ['resource', 0],
    ['advancedResource', 0],
    ['advanced_resource', 0],
    ['resourceMax', 100],
    ['resource_max', 100],
    ['advancedResourceMax', 100],
    ['advanced_resource_max', 100]
  ];
  for (const [field, value] of cases) {
    const roster = makeRoster();
    const before = structuredClone(roster);
    const actor = roster[0];
    const originalDescriptor = Object.getOwnPropertyDescriptor(actor, field);
    let getterCalls = 0;
    let resolverCalls = 0;
    Object.defineProperty(actor, field, {
      enumerable: true,
      configurable: true,
      get() {
        getterCalls += 1;
        return value;
      }
    });
    const resolver = ({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    };
    let failure = null;
    try {
      transitionWith(resolver)(roster, action(), {
        rng: new RandomStream(861),
        eventKey: 'native-ledger-accessor-' + field
      });
    } catch (error) {
      failure = error;
    } finally {
      if (originalDescriptor) Object.defineProperty(actor, field, originalDescriptor);
      else delete actor[field];
    }
    assert.equal(failure?.code, 'STRATEGY_NATIVE_LEDGER_STATE_INVALID',
      field + ': caller ledger accessors must fail at the Native pre-clone boundary');
    assert.equal(failure?.field, field);
    assert.equal(failure?.reason, 'accessor');
    assert.equal(getterCalls, 0, field + ': structuredClone must never execute the accessor');
    assert.equal(resolverCalls, 0, field + ': invalid ledger data must not reach the resolver');
    assert.deepEqual(roster, before, field + ': rejected accessor must leave caller state unchanged');
  }
}

// Inherited aliases are also rejected before structuredClone can erase them.
// This matters even where another own alias carries the same numeric value:
// the resource/token reader must observe the source's complete alias set.
{
  const cases = [
    ['tokensMax', 40],
    ['resource_max', 100],
    ['advanced_resource', 0]
  ];
  for (const [field, value] of cases) {
    const roster = makeRoster();
    const before = structuredClone(roster);
    const actor = roster[0];
    const originalPrototype = Object.getPrototypeOf(actor);
    const originalDescriptor = Object.getOwnPropertyDescriptor(actor, field);
    if (originalDescriptor) delete actor[field];
    const inheritedPrototype = Object.create(originalPrototype);
    Object.defineProperty(inheritedPrototype, field, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
    Object.setPrototypeOf(actor, inheritedPrototype);
    let resolverCalls = 0;
    const resolver = ({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    };
    let failure = null;
    try {
      transitionWith(resolver)(roster, action(), {
        rng: new RandomStream(862),
        eventKey: 'native-ledger-inherited-' + field
      });
    } catch (error) {
      failure = error;
    } finally {
      Object.setPrototypeOf(actor, originalPrototype);
      if (originalDescriptor) Object.defineProperty(actor, field, originalDescriptor);
      else delete actor[field];
    }
    assert.equal(failure?.code, 'STRATEGY_NATIVE_LEDGER_STATE_INVALID',
      field + ': inherited ledger aliases must not disappear during structuredClone');
    assert.equal(failure?.field, field);
    assert.equal(failure?.reason, 'inherited');
    assert.equal(resolverCalls, 0, field + ': inherited ledger data must not reach the resolver');
    assert.deepEqual(roster, before, field + ': rejected inherited alias must leave caller state unchanged');
  }
}

// A later combatant Proxy must not be able to rewrite an earlier row after
// its own-data preflight. The first-pass roster validator observes the later
// ownKeys trap; the ledger gate then rejects the newly installed accessor before
// a resolver or roster detachment can execute it.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const actor = roster[0];
  const originalTarget = roster[1];
  const originalTokens = Object.getOwnPropertyDescriptor(actor, 'tokens');
  let getterCalls = 0;
  let resolverCalls = 0;
  let laterOwnKeysCalls = 0;
  const laterTarget = new Proxy(originalTarget, {
    ownKeys(target) {
      laterOwnKeysCalls += 1;
      if (laterOwnKeysCalls === 1) {
        Object.defineProperty(actor, 'tokens', {
          enumerable: true,
          configurable: true,
          get() {
            getterCalls += 1;
            return originalTokens.value;
          }
        });
      }
      return Reflect.ownKeys(target);
    }
  });
  roster[1] = laterTarget;
  let failure = null;
  try {
    transitionWith(({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    })(roster, action(), {
      rng: new RandomStream(863),
      eventKey: 'native-ledger-cross-row-ownkeys-mutation'
    });
  } catch (error) {
    failure = error;
  } finally {
    roster[1] = originalTarget;
    Object.defineProperty(actor, 'tokens', originalTokens);
  }
  assert.ok(laterOwnKeysCalls > 0,
    'the later combatant Proxy must execute its ownKeys trap during preflight');
  assert.equal(failure?.code, 'STRATEGY_NATIVE_LEDGER_STATE_INVALID',
    'the ledger boundary must reject the cross-row accessor mutation');
  assert.equal(failure?.field, 'tokens');
  assert.equal(failure?.reason, 'accessor');
  assert.equal(getterCalls, 0,
    'neither preflight nor recursive roster detachment may invoke the installed accessor');
  assert.equal(resolverCalls, 0,
    'cross-row ledger tampering must fail before Native resolver execution');
  assert.deepEqual(roster, before,
    'cross-row ledger tampering must leave actor, target, token and resource state unchanged');
}

// A valid later combatant Proxy may poison the page Array iterator during
// ownKeys without changing any state. The post-snapshot Native resolver,
// mutation validation, timed-effect advancement and settlement path must use
// captured/indexed traversal and still complete normally.
{
  const roster = makeRoster();
  const before = structuredClone(roster);
  const originalTarget = roster[1];
  let ownKeysCalls = 0;
  let resolverCalls = 0;
  let result = null;
  let failure = null;
  const originalIterator = Array.prototype[Symbol.iterator];
  const originalCritChance = Object.getOwnPropertyDescriptor(Object.prototype, 'critChance');
  const originalRetaliationCritChance = Object.getOwnPropertyDescriptor(Object.prototype, 'retaliationCritChance');
  let inheritedOptionalCritReads = 0;
  const originalMapHasInstance = Object.getOwnPropertyDescriptor(Map, Symbol.hasInstance);
  const originalSetHasInstance = Object.getOwnPropertyDescriptor(Set, Symbol.hasInstance);
  const originalDateHasInstance = Object.getOwnPropertyDescriptor(Date, Symbol.hasInstance);
  const originalRegExpHasInstance = Object.getOwnPropertyDescriptor(RegExp, Symbol.hasInstance);
  const originalArrayBufferHasInstance = Object.getOwnPropertyDescriptor(ArrayBuffer, Symbol.hasInstance);
  const originalDataViewHasInstance = Object.getOwnPropertyDescriptor(DataView, Symbol.hasInstance);
  const originalArrayBufferIsView = Object.getOwnPropertyDescriptor(ArrayBuffer, 'isView');
  roster[1] = new Proxy(originalTarget, {
    ownKeys(target) {
      ownKeysCalls += 1;
      Array.prototype[Symbol.iterator] = function () {
        throw new Error('poisoned page Array iterator must not escape snapshot');
      };
      // A later row trap can mutate the global prototype after the Native
      // row descriptor phase has begun. Detached records must use an inert
      // prototype so these optional Engine reads never consult these getters.
      Object.defineProperty(Object.prototype, 'critChance', {
        configurable: true,
        get() { inheritedOptionalCritReads += 1; return undefined; }
      });
      Object.defineProperty(Object.prototype, 'retaliationCritChance', {
        configurable: true,
        get() { inheritedOptionalCritReads += 1; return undefined; }
      });
      Object.defineProperty(Map, Symbol.hasInstance, {
        value: () => false, configurable: true
      });
      Object.defineProperty(Set, Symbol.hasInstance, {
        value: () => false, configurable: true
      });
      Object.defineProperty(Date, Symbol.hasInstance, {
        value: () => false, configurable: true
      });
      Object.defineProperty(RegExp, Symbol.hasInstance, {
        value: () => false, configurable: true
      });
      Object.defineProperty(ArrayBuffer, Symbol.hasInstance, {
        value: () => false, configurable: true
      });
      Object.defineProperty(DataView, Symbol.hasInstance, {
        value: () => false, configurable: true
      });
      Object.defineProperty(ArrayBuffer, 'isView', {
        value: () => false, configurable: true, writable: true
      });
      return Reflect.ownKeys(target);
    }
  });
  const suppliedAction = action();
  suppliedAction.resourceTransition = { gain: 5 };
  try {
    result = transitionWith(({ state }) => {
      resolverCalls += 1;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    })(roster, suppliedAction, {
      rng: new RandomStream(864),
      eventKey: 'native-valid-roster-ownkeys-iterator-poison'
    });

    // Native has already exercised deep equality through validateResolverMutation
    // while the hostile page iterator is still installed. Cover unordered
    // collection and cycle semantics directly under the same condition.
    assert.equal(isDeepStrictEqual(
      { nested: [1, { value: 'same' }] },
      { nested: [1, { value: 'same' }] }
    ), true, 'deep equality must compare matching JSON-like records without Array iteration');
    assert.equal(isDeepStrictEqual(
      { nested: [1, { value: 'left' }] },
      { nested: [1, { value: 'right' }] }
    ), false, 'deep equality must still detect unequal nested values');
    const leftMap = new Map();
    const rightMap = new Map();
    leftMap.set(leftMap, { value: 1 });
    rightMap.set(rightMap, { value: 1 });
    assert.equal(isDeepStrictEqual(leftMap, rightMap), true,
      'unordered Map comparison must preserve self-cycle equality without Array iteration');
    const leftSet = new Set();
    const rightSet = new Set();
    leftSet.add(leftSet);
    rightSet.add(rightSet);
    assert.equal(isDeepStrictEqual(leftSet, rightSet), true,
      'unordered Set comparison must preserve self-cycle equality without Array iteration');

    const leftUnorderedMap = new Map();
    leftUnorderedMap.set('first', { score: 1 });
    leftUnorderedMap.set('second', { score: 2 });
    const rightUnorderedMap = new Map();
    rightUnorderedMap.set('second', { score: 2 });
    rightUnorderedMap.set('first', { score: 1 });
    assert.equal(isDeepStrictEqual(leftUnorderedMap, rightUnorderedMap), true,
      'Map equality must remain insertion-order independent while the page iterator is poisoned');
    const unequalUnorderedMap = new Map();
    unequalUnorderedMap.set('second', { score: 2 });
    unequalUnorderedMap.set('first', { score: 3 });
    assert.equal(isDeepStrictEqual(leftUnorderedMap, unequalUnorderedMap), false,
      'Map equality must still compare matched entry values');
    const leftUnorderedSet = new Set();
    leftUnorderedSet.add({ value: 'first' });
    leftUnorderedSet.add({ value: 'second' });
    const rightUnorderedSet = new Set();
    rightUnorderedSet.add({ value: 'second' });
    rightUnorderedSet.add({ value: 'first' });
    assert.equal(isDeepStrictEqual(leftUnorderedSet, rightUnorderedSet), true,
      'Set equality must remain insertion-order independent without Array iteration');
    const unequalUnorderedSet = new Set();
    unequalUnorderedSet.add({ value: 'first' });
    unequalUnorderedSet.add({ value: 'different' });
    assert.equal(isDeepStrictEqual(leftUnorderedSet, unequalUnorderedSet), false,
      'Set equality must still reject unequal members while the page iterator and @@hasInstance are poisoned');

    const mapWithShadowedSize = new Map();
    mapWithShadowedSize.set('entry', 1);
    Object.defineProperty(mapWithShadowedSize, 'size', { value: 99 });
    const expectedMapSize = new Map();
    expectedMapSize.set('entry', 1);
    assert.equal(isDeepStrictEqual(mapWithShadowedSize, expectedMapSize), true,
      'Map brand and cardinality must come from captured internal-slot accessors, not a shadowed size property');
    const setWithShadowedSize = new Set();
    setWithShadowedSize.add('entry');
    Object.defineProperty(setWithShadowedSize, 'size', { value: 99 });
    const expectedSetSize = new Set();
    expectedSetSize.add('entry');
    assert.equal(isDeepStrictEqual(setWithShadowedSize, expectedSetSize), true,
      'Set brand and cardinality must come from captured internal-slot accessors, not a shadowed size property');
    assert.equal(isDeepStrictEqual(Object.create(Map.prototype), new Map()), false,
      'a Map-prototype impostor without a Map internal slot must not compare equal to a real Map');
    assert.equal(isDeepStrictEqual(Object.create(Set.prototype), new Set()), false,
      'a Set-prototype impostor without a Set internal slot must not compare equal to a real Set');

    assert.equal(isDeepStrictEqual(new Date(123), new Date(123)), true,
      'Date brand/equality must use its captured internal-slot operation');
    assert.equal(isDeepStrictEqual(new Date(123), new Date(124)), false,
      'unequal Dates must not fall through to empty-record equality');

    assert.equal(isDeepStrictEqual(/native/gi, /native/gi), true,
      'RegExp equality must use captured source and flag accessors');
    assert.equal(isDeepStrictEqual(/native/g, /native/i), false,
      'unequal RegExp flags must not be hidden by poisoned @@hasInstance');

    const makeBuffer = (first, second) => {
      const buffer = new ArrayBuffer(2);
      const bytes = new Uint8Array(buffer);
      bytes[0] = first;
      bytes[1] = second;
      return buffer;
    };
    assert.equal(isDeepStrictEqual(makeBuffer(1, 2), makeBuffer(1, 2)), true,
      'ArrayBuffer equality must use its captured byteLength brand accessor');
    assert.equal(isDeepStrictEqual(makeBuffer(1, 2), makeBuffer(1, 3)), false,
      'unequal ArrayBuffers must not fall through to empty-record equality');

    const makeDataView = (first, second) => {
      const buffer = new ArrayBuffer(2);
      const view = new DataView(buffer);
      view.setUint8(0, first);
      view.setUint8(1, second);
      return view;
    };
    assert.equal(isDeepStrictEqual(makeDataView(4, 5), makeDataView(4, 5)), true,
      'DataView equality must use its captured internal-slot getters');
    assert.equal(isDeepStrictEqual(makeDataView(4, 5), makeDataView(4, 6)), false,
      'unequal DataViews must not be mistaken for empty records');

    const leftTyped = new Uint16Array(2);
    leftTyped[0] = 7;
    leftTyped[1] = 8;
    const rightTyped = new Uint16Array(2);
    rightTyped[0] = 7;
    rightTyped[1] = 8;
    const unequalTyped = new Uint16Array(2);
    unequalTyped[0] = 7;
    unequalTyped[1] = 9;
    assert.equal(isDeepStrictEqual(leftTyped, rightTyped), true,
      'typed-array views must keep their indexed element comparison');
    assert.equal(isDeepStrictEqual(leftTyped, unequalTyped), false,
      'unequal typed-array views must still be rejected after ArrayBuffer.isView is poisoned');

    assert.equal(isDeepStrictEqual(new Proxy(new Date(7), {}), new Proxy(new Date(7), {})), false,
      'Date proxies without internal slots must not be treated as matching empty Dates');
    assert.equal(isDeepStrictEqual(new Proxy(/native/g, {}), new Proxy(/native/g, {})), false,
      'RegExp proxies without internal slots must not be treated as matching empty regexps');
    assert.equal(isDeepStrictEqual(new Proxy(makeBuffer(2, 3), {}), new Proxy(makeBuffer(2, 3), {})), false,
      'ArrayBuffer proxies without internal slots must not be treated as matching empty buffers');
    assert.equal(isDeepStrictEqual(new Proxy(makeDataView(2, 3), {}), new Proxy(makeDataView(2, 3), {})), false,
      'DataView proxies without internal slots must not be treated as matching empty views');
    const typedProxyLeft = new Uint16Array(2);
    typedProxyLeft[0] = 1;
    typedProxyLeft[1] = 2;
    const typedProxyRight = new Uint16Array(2);
    typedProxyRight[0] = 1;
    typedProxyRight[1] = 2;
    assert.equal(isDeepStrictEqual(new Proxy(typedProxyLeft, {}), new Proxy(typedProxyRight, {})), false,
      'typed-array proxies without internal slots must not be treated as matching empty views');
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype[Symbol.iterator] = originalIterator;
    if (originalCritChance) Object.defineProperty(Object.prototype, 'critChance', originalCritChance);
    else delete Object.prototype.critChance;
    if (originalRetaliationCritChance) Object.defineProperty(Object.prototype, 'retaliationCritChance', originalRetaliationCritChance);
    else delete Object.prototype.retaliationCritChance;
    if (originalMapHasInstance) Object.defineProperty(Map, Symbol.hasInstance, originalMapHasInstance);
    else delete Map[Symbol.hasInstance];
    if (originalSetHasInstance) Object.defineProperty(Set, Symbol.hasInstance, originalSetHasInstance);
    else delete Set[Symbol.hasInstance];
    if (originalDateHasInstance) Object.defineProperty(Date, Symbol.hasInstance, originalDateHasInstance);
    else delete Date[Symbol.hasInstance];
    if (originalRegExpHasInstance) Object.defineProperty(RegExp, Symbol.hasInstance, originalRegExpHasInstance);
    else delete RegExp[Symbol.hasInstance];
    if (originalArrayBufferHasInstance) Object.defineProperty(ArrayBuffer, Symbol.hasInstance, originalArrayBufferHasInstance);
    else delete ArrayBuffer[Symbol.hasInstance];
    if (originalDataViewHasInstance) Object.defineProperty(DataView, Symbol.hasInstance, originalDataViewHasInstance);
    else delete DataView[Symbol.hasInstance];
    if (originalArrayBufferIsView) Object.defineProperty(ArrayBuffer, 'isView', originalArrayBufferIsView);
    else delete ArrayBuffer.isView;
    roster[1] = originalTarget;
  }
  assert.ok(ownKeysCalls > 0,
    'the valid later combatant must execute its ownKeys trap');
  assert.equal(failure, null,
    'a valid Native transition must not consume the page Array iterator after snapshot');
  assert.equal(inheritedOptionalCritReads, 0,
    'detached Native records must not inherit late Object.prototype crit getters');
  assert.equal(resolverCalls, 1,
    'the non-attack resolver must run exactly once with a valid poisoned-iterator roster');
  assert.equal(result.afterState[0].tokens, 9,
    'the token settlement must commit on the detached roster');
  assert.equal(result.afterState[0].resource, 5,
    'the explicit Advanced Resource gain must commit on the detached roster');
  assert.equal(Object.getPrototypeOf(result.afterState[0]), null,
    'the maintained Engine terminal-state consumer must receive a supported null-prototype combatant');
  assert.equal(result.afterState[1].tokens, 20);
  assert.equal(result.afterState[1].resource, 0);
  assert.deepEqual(roster, before,
    'successful transition must not mutate the caller-owned roster');
}

// An unequal nested state must remain a rejection through the Native bridge
// itself while the later-row ownKeys trap keeps Array iteration poisoned.
{
  const roster = makeRoster();
  roster[0].deepEqualityMismatchProbe = {
    nested: { value: 1 },
    rows: [{ key: 'alpha' }, { key: 'beta' }]
  };
  const before = structuredClone(roster);
  const originalTarget = roster[1];
  const originalIterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
  const originalObjectKeys = Object.getOwnPropertyDescriptor(Object, 'keys');
  const mapDescriptors = {
    has: Object.getOwnPropertyDescriptor(Map.prototype, 'has'),
    get: Object.getOwnPropertyDescriptor(Map.prototype, 'get'),
    set: Object.getOwnPropertyDescriptor(Map.prototype, 'set')
  };
  const setDescriptors = {
    has: Object.getOwnPropertyDescriptor(Set.prototype, 'has'),
    add: Object.getOwnPropertyDescriptor(Set.prototype, 'add')
  };
  const weakSetDescriptors = {
    has: Object.getOwnPropertyDescriptor(WeakSet.prototype, 'has'),
    add: Object.getOwnPropertyDescriptor(WeakSet.prototype, 'add'),
    delete: Object.getOwnPropertyDescriptor(WeakSet.prototype, 'delete')
  };
  const poisonedCollectionCalls = {
    mapHas: 0, mapGet: 0, mapSet: 0, setHas: 0, setAdd: 0,
    weakSetHas: 0, weakSetAdd: 0, weakSetDelete: 0
  };
  let ownKeysCalls = 0;
  let objectKeysCalls = 0;
  let resolverCalls = 0;
  let failure = null;
  roster[1] = new Proxy(originalTarget, {
    ownKeys(target) {
      ownKeysCalls += 1;
      Object.defineProperty(Array.prototype, Symbol.iterator, {
        configurable: true,
        enumerable: false,
        writable: true,
        value() {
          throw new Error('poisoned Array iterator during unequal Native deep comparison');
        }
      });
      Object.defineProperty(Object, 'keys', {
        configurable: true,
        enumerable: false,
        writable: true,
        value() {
          objectKeysCalls += 1;
          return [];
        }
      });
      Object.defineProperty(Map.prototype, 'has', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCollectionCalls.mapHas += 1; return false; }
      });
      Object.defineProperty(Map.prototype, 'get', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCollectionCalls.mapGet += 1; return undefined; }
      });
      Object.defineProperty(Map.prototype, 'set', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCollectionCalls.mapSet += 1; return this; }
      });
      Object.defineProperty(Set.prototype, 'has', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCollectionCalls.setHas += 1; return false; }
      });
      Object.defineProperty(Set.prototype, 'add', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCollectionCalls.setAdd += 1; return this; }
      });
      Object.defineProperty(WeakSet.prototype, 'has', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCollectionCalls.weakSetHas += 1; return false; }
      });
      Object.defineProperty(WeakSet.prototype, 'add', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCollectionCalls.weakSetAdd += 1; return this; }
      });
      Object.defineProperty(WeakSet.prototype, 'delete', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCollectionCalls.weakSetDelete += 1; return false; }
      });
      return Reflect.ownKeys(target);
    }
  });
  try {
    transitionWith(({ state }) => {
      resolverCalls += 1;
      state[0].deepEqualityMismatchProbe.nested.value = 2;
      return { afterState: state.slice(), mutations: [], uncertainty: [] };
    })(roster, action(), {
      rng: new RandomStream(865),
      eventKey: 'native-unequal-nested-ownkeys-iterator-poison'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Array.prototype, Symbol.iterator, originalIterator);
    Object.defineProperty(Object, 'keys', originalObjectKeys);
    Object.defineProperty(Map.prototype, 'has', mapDescriptors.has);
    Object.defineProperty(Map.prototype, 'get', mapDescriptors.get);
    Object.defineProperty(Map.prototype, 'set', mapDescriptors.set);
    Object.defineProperty(Set.prototype, 'has', setDescriptors.has);
    Object.defineProperty(Set.prototype, 'add', setDescriptors.add);
    Object.defineProperty(WeakSet.prototype, 'has', weakSetDescriptors.has);
    Object.defineProperty(WeakSet.prototype, 'add', weakSetDescriptors.add);
    Object.defineProperty(WeakSet.prototype, 'delete', weakSetDescriptors.delete);
    roster[1] = originalTarget;
  }
  assert.ok(ownKeysCalls > 0,
    'the later combatant ownKeys trap must poison iteration before resolver validation');
  assert.equal(objectKeysCalls, 0,
    'resolver mutation validation must not dispatch through poisoned Object.keys');
  assert.deepEqual(poisonedCollectionCalls,
    {
      mapHas: 0, mapGet: 0, mapSet: 0, setHas: 0, setAdd: 0,
      weakSetHas: 0, weakSetAdd: 0, weakSetDelete: 0
    },
    'resolver identity, mutation tracking and snapshot cycles must use captured Map/Set/WeakSet methods');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'keys'), originalObjectKeys,
    'restore the exact Object.keys descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Map.prototype, 'has'), mapDescriptors.has);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Map.prototype, 'get'), mapDescriptors.get);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Map.prototype, 'set'), mapDescriptors.set);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Set.prototype, 'has'), setDescriptors.has);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Set.prototype, 'add'), setDescriptors.add);
  assert.deepEqual(Object.getOwnPropertyDescriptor(WeakSet.prototype, 'has'), weakSetDescriptors.has);
  assert.deepEqual(Object.getOwnPropertyDescriptor(WeakSet.prototype, 'add'), weakSetDescriptors.add);
  assert.deepEqual(Object.getOwnPropertyDescriptor(WeakSet.prototype, 'delete'), weakSetDescriptors.delete);
  assert.equal(resolverCalls, 1,
    'the non-attack resolver must run once before rejecting the nested mutation');
  assert.equal(failure?.code, 'STRATEGY_RESOLVER_UNDECLARED_MUTATION',
    'the Native mutation boundary must reject unequal nested data while iteration is poisoned');
  assert.equal(failure?.field, 'deepEqualityMismatchProbe');
  assert.deepEqual(roster, before,
    'rejected nested state must leave caller token/resource/HP state unchanged');
}

// The Aegis Effects validator and expiry transaction execute after the Native
// roster snapshot has run caller-owned reflection traps. Keep their descriptor,
// knownness, numeric and identity checks independent from mutable same-realm
// Object/Array/Number/Set/WeakSet/Function intrinsics.
{
  const protector = effects.makeCombatant({
    id: 'aegis-intrinsic-protector',
    side: 'ally',
    class: 'Cleric',
    hp: 1000,
    maxHP: 1000,
    tokens: 8,
    tokensMax: 40,
    resource: 0,
    resourceMax: 100,
    advancedResourceName: 'Grace'
  });
  const recipient = effects.makeCombatant({
    id: 'aegis-intrinsic-recipient',
    side: 'ally',
    class: 'Warrior',
    hp: 700,
    maxHP: 1000,
    tokens: 8,
    tokensMax: 40,
    resource: 0,
    resourceMax: 100,
    advancedResourceName: 'Rage'
  });
  effects.applyAegisProtection(recipient, protector);
  assert.equal(effects.validateAegisProtectionState(recipient).length, 1);

  const slots = [
    [Object, 'getOwnPropertyDescriptor'],
    [Object, 'defineProperty'],
    [Object, 'create'],
    [Object, 'freeze'],
    [Object, 'isExtensible'],
    [Object, 'getPrototypeOf'],
    [Object.prototype, 'hasOwnProperty'],
    [Array, 'isArray'],
    [Number, 'isInteger'],
    [Number, 'isFinite'],
    [Set.prototype, 'has'],
    [Set.prototype, 'add'],
    [WeakSet.prototype, 'has'],
    [WeakSet.prototype, 'add'],
    [Reflect, 'apply'],
    [Function.prototype, 'call']
  ];
  const readOriginalDescriptor = Object.getOwnPropertyDescriptor;
  const descriptors = [];
  const poisonedCalls = {};
  for (let index = 0; index < slots.length; index += 1) {
    const [owner, key] = slots[index];
    descriptors.push(readOriginalDescriptor(owner, key));
    poisonedCalls[String(index)] = 0;
  }
  const originalReflectApply = Reflect.apply;
  const poisonProxy = new Proxy({}, {
    ownKeys() {
      const poisonValues = [
        () => undefined,
        () => undefined,
        () => ({}),
        value => value,
        () => false,
        () => null,
        () => true,
        () => false,
        () => true,
        () => true,
        () => false,
        function () { return this; },
        () => false,
        function () { return this; },
        (...args) => originalReflectApply(...args),
        () => { throw new Error('Aegis Effects must not call Function.prototype.call after a source trap'); }
      ];
      for (let index = 0; index < slots.length; index += 1) {
        const [owner, key] = slots[index];
        const poison = poisonValues[index];
        Reflect.defineProperty(owner, key, {
          configurable: true,
          enumerable: false,
          writable: true,
          value: function () {
            poisonedCalls[String(index)] += 1;
            return poison.apply(this, arguments);
          }
        });
      }
      return [];
    }
  });
  let validation = null;
  let expired = null;
  let failure = null;
  try {
    Reflect.ownKeys(poisonProxy);
    validation = effects.validateAegisProtectionState(recipient);
    expired = effects.advanceAegisProtectionAction([recipient], protector.id);
  } catch (error) {
    failure = error;
  } finally {
    for (let index = 0; index < slots.length; index += 1) {
      const [owner, key] = slots[index];
      Reflect.defineProperty(owner, key, descriptors[index]);
    }
  }
  assert.equal(failure, null,
    'Aegis validation and expiry must remain executable after a later-row reflection trap');
  assert.equal(validation.length, 1);
  assert.equal(expired.length, 1);
  assert.equal(expired[0].recipientId, recipient.id);
  assert.equal(expired[0].protectorId, protector.id);
  assert.equal(recipient.aegisProtections.length, 0,
    'the protected ledger must expire after exactly one owner action');
  for (let index = 0; index < slots.length; index += 1) {
    assert.equal(poisonedCalls[String(index)], 0,
      'Aegis Effects must not dispatch through poisoned intrinsic ' + slots[index][1]);
    assert.deepEqual(
      readOriginalDescriptor(slots[index][0], slots[index][1]),
      descriptors[index],
      'restore the exact poisoned intrinsic descriptor for ' + slots[index][1]
    );
  }
}

// Positive control: the proxy-free roster continues through the same bridge.
{
  const { result } = execute(noMutationResolver);
  assert.equal(result.afterState.find(unit => unit.id === 'token-ledger-owner').tokens, 9);
}

// Preserve Advanced Resource knownness across Native token settlement:
// missing current/max aliases and explicit null remain unknown, zero is valid,
// and conflicting aliases cannot be chosen by read or transition code.
{
  const absent = makeRoster()[0];
  delete absent.resource;
  delete absent.resourceMax;
  const absentBefore = structuredClone(absent);
  assert.throws(() => readAdvancedResource(absent),
    error => error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceFields.includes('resource'),
    'a missing current resource alias must remain unknown rather than default to zero');
  assert.deepEqual(absent, absentBefore,
    'a rejected missing-resource read must not materialize or mutate resource state');

  const absentMaximum = makeRoster()[0];
  delete absentMaximum.resourceMax;
  const absentMaximumBefore = structuredClone(absentMaximum);
  assert.throws(() => readAdvancedResource(absentMaximum),
    error => error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceMaxFields.includes('resourceMax'),
    'a missing maximum alias must remain unknown rather than default to one hundred');
  assert.deepEqual(absentMaximum, absentMaximumBefore,
    'a rejected missing-maximum read must not materialize or mutate resource state');

  const explicitNull = makeRoster()[0];
  explicitNull.resource = null;
  assert.throws(() => readAdvancedResource(explicitNull),
    error => error.code === 'RESOURCE_STATE_UNKNOWN',
    'explicit null remains unknown rather than being defaulted to zero');
  const zero = makeRoster()[0];
  zero.advanced_resource = 0;
  assert.equal(readAdvancedResource(zero).value, 0,
    'zero aliases remain valid and equivalent');
  const conflicting = makeRoster()[0];
  conflicting.advanced_resource = 1;
  assert.throws(() => readAdvancedResource(conflicting),
    error => error.code === 'RESOURCE_STATE_ALIAS_CONFLICT',
    'conflicting resource aliases remain a failure rather than being normalized');
}


// A valid later-row ownKeys Proxy may replace Array.prototype find/filter/map
// after the roster snapshot begins. The Native bridge must preserve actor
// lookup, Aegis participant branding/substitution and owner-turn expiry without
// invoking those page-owned methods or losing branded participants.
{
  const roster = makeRoster();
  const actor = roster[0];
  const protectedAlly = effects.makeCombatant({
    id: 'token-ledger-aegis-recipient', side: 'ally', class: 'Cleric',
    hp: 800, maxHP: 1000, tokens: 8, tokensMax: 40,
    resource: 0, resourceMax: 100, advancedResourceName: 'Grace'
  });
  effects.applyAegisProtection(protectedAlly, actor);
  roster.push(protectedAlly);

  const originalLaterRow = roster[1];
  originalLaterRow.sourceFieldStates = {
    chaosMarks: 'number_zero',
    stunTurns: 'number_zero',
    burnTurns: 'number_zero',
    burnDamagePenaltyActive: 'boolean_false',
    burnActionPending: 'boolean_false'
  };
  const methodNames = ['find', 'filter', 'map', 'some', 'includes', 'every'];
  const originalDescriptors = Object.create(null);
  const poisonedCalls = {};
  const poisonedStacks = Object.create(null);
  for (let index = 0; index < methodNames.length; index += 1) {
    const method = methodNames[index];
    originalDescriptors[method] = Object.getOwnPropertyDescriptor(Array.prototype, method);
    poisonedCalls[method] = 0;
    poisonedStacks[method] = [];
  }
  const originalArrayZeroDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayLengthDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'length');
  let inheritedIndexSetterCalls = 0;
  let inheritedIndexSetterStack = null;
  let ownKeysCalls = 0;
  let resolverCalls = 0;
  let result = null;
  let failure = null;

  roster[1] = new Proxy(originalLaterRow, {
    ownKeys(target) {
      ownKeysCalls += 1;
      for (let index = 0; index < methodNames.length; index += 1) {
        const method = methodNames[index];
        Object.defineProperty(Array.prototype, method, {
          configurable: true,
          enumerable: false,
          writable: true,
          value() {
            poisonedCalls[method] += 1;
            if (poisonedStacks[method].length < 4) {
              const stackRows = poisonedStacks[method];
              Object.defineProperty(stackRows, String(stackRows.length), {
                value: new Error('poisoned Array.' + method).stack,
                configurable: true, enumerable: true, writable: true
              });
            }
            // If a class whitelist regresses to live includes(), returning
            // true would admit an unsupported class. The contract below expects
            // the fixed indexed whitelist to reject it without reaching here.
            if (method === 'includes') return true;
            return Reflect.apply(originalDescriptors[method].value, this, arguments);
          }
        });
      }
      Object.defineProperty(Array.prototype, '0', {
        configurable: true,
        enumerable: false,
        get() { return undefined; },
        set() {
          inheritedIndexSetterCalls += 1;
          if (inheritedIndexSetterStack === null) {
            inheritedIndexSetterStack = new Error('inherited Array index setter').stack;
          }
        }
      });
      return Reflect.ownKeys(target);
    }
  });

  const suppliedAction = action();
  suppliedAction.skill = { name: 'Aegis Snapshot Method Probe', kind: 'support', cost: 5 };
  const resolver = ({ state }) => {
    resolverCalls += 1;
    // This resolver leaves the working roster unchanged. Returning it directly
    // keeps this canary focused on Engine-owned post-snapshot allocations,
    // rather than a test callback's ambient Array#slice implementation.
    return { afterState: state, mutations: [], uncertainty: [] };
  };
  const transition = NativeTransition.createNativeActionTransition({
    actionResolvers: { 'Aegis Snapshot Method Probe': resolver },
    publicEventProjector: ({ result: actionResult }) => [{
      type: 'aegis_snapshot_method_probe',
      aegisExpired: actionResult.aegisExpired || []
    }]
  });

  try {
    result = transition(roster, suppliedAction, {
      rng: new RandomStream(866),
      eventKey: 'native-aegis-post-snapshot-array-method-poison'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (let index = 0; index < methodNames.length; index += 1) {
      const method = methodNames[index];
      Object.defineProperty(Array.prototype, method, originalDescriptors[method]);
    }
    if (originalArrayZeroDescriptor) {
      Object.defineProperty(Array.prototype, '0', originalArrayZeroDescriptor);
    } else {
      delete Array.prototype[0];
    }
    Object.defineProperty(Array.prototype, 'length', originalArrayLengthDescriptor);
    roster[1] = originalLaterRow;
  }

  assert.ok(ownKeysCalls > 0,
    'the valid later-row ownKeys trap must run before post-snapshot Native logic');
  assert.equal(failure, null,
    'a valid Aegis Native transition must not dispatch through poisoned find/filter/map');
  assert.deepEqual(poisonedCalls, {
    find: 0, filter: 0, map: 0, some: 0, includes: 0, every: 0
  },
    'post-snapshot actor lookup, Aegis selection, expiry detection and substitution must not call page methods; stacks: '
      + JSON.stringify(poisonedStacks));
  assert.equal(inheritedIndexSetterCalls, 0,
    'post-snapshot internal arrays must not dispatch through inherited Array.prototype[0] setters; stack: '
      + inheritedIndexSetterStack);
  assert.equal(resolverCalls, 1,
    'the custom non-attack resolver must run once after correct Aegis participant branding');
  assert.equal(result.afterState[2].id, 'token-ledger-aegis-recipient',
    'the Engine-branded Aegis recipient must retain its original roster slot');
  assert.equal(result.afterState[2].aegisProtections.length, 0,
    'the exact Engine-owned recipient ledger must expire on its protector own action');
  assert.deepEqual(result.events[0].aegisExpired, [{
    recipientId: 'token-ledger-aegis-recipient',
    protectorId: 'token-ledger-owner',
    source: 'Aegis Intervention'
  }], 'the public lifecycle event must retain the correct branded Aegis expiry identity');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '0'), originalArrayZeroDescriptor,
    'restore the exact original Array.prototype[0] descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'length'), originalArrayLengthDescriptor,
    'restore Array.prototype length after installing a numeric index setter');
  for (let index = 0; index < methodNames.length; index += 1) {
    const method = methodNames[index];
    assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, method), originalDescriptors[method],
      method + ' must be restored to its exact original descriptor');
  }
}


// A later-row descriptor trap may poison membership methods before Native
// mechanic validation and before the built-in Heal class-kit resolver. The
// complete R246 sidecar forces sourceKeys, source-state and Burn tuple checks
// through the poisoned phase. A poisoned includes() returns true deliberately;
// an unsupported Warrior must still be rejected by the canonical Heal kit.
{
  const roster = makeRoster();
  roster[0].class = 'Warrior';
  const originalLaterRow = roster[1];
  originalLaterRow.sourceFieldStates = {
    chaosMarks: 'number_zero',
    stunTurns: 'number_zero',
    burnTurns: 'number_zero',
    burnDamagePenaltyActive: 'boolean_false',
    burnActionPending: 'boolean_false'
  };
  const methodNames = ['includes', 'every'];
  const originals = Object.create(null);
  const poisonedCalls = { includes: 0, every: 0 };
  for (let index = 0; index < methodNames.length; index += 1) {
    const method = methodNames[index];
    originals[method] = Object.getOwnPropertyDescriptor(Array.prototype, method);
  }
  const originalZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayLengthDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'length');
  let ownKeysCalls = 0;
  let failure = null;
  roster[1] = new Proxy(originalLaterRow, {
    ownKeys(target) {
      ownKeysCalls += 1;
      for (let index = 0; index < methodNames.length; index += 1) {
        const method = methodNames[index];
        Object.defineProperty(Array.prototype, method, {
          configurable: true,
          enumerable: false,
          writable: true,
          value() {
            poisonedCalls[method] += 1;
            if (method === 'includes') return true;
            return Reflect.apply(originals[method].value, this, arguments);
          }
        });
      }
      return Reflect.ownKeys(target);
    }
  });

  try {
    const transition = NativeTransition.createNativeActionTransition();
    transition(roster, action(), {
      rng: new RandomStream(867),
      eventKey: 'native-class-whitelist-includes-poison'
    });
  } catch (error) {
    failure = error;
  } finally {
    for (let index = 0; index < methodNames.length; index += 1) {
      const method = methodNames[index];
      Object.defineProperty(Array.prototype, method, originals[method]);
    }
    if (originalZero) Object.defineProperty(Array.prototype, '0', originalZero);
    else delete Array.prototype[0];
    Object.defineProperty(Array.prototype, 'length', originalArrayLengthDescriptor);
    roster[1] = originalLaterRow;
  }

  assert.ok(ownKeysCalls > 0, 'the hostile later-row ownKeys trap must run');
  assert.equal(failure?.code, 'STRATEGY_HEAL_CLASS_NOT_VALIDATED',
    'canonical Heal class membership must reject Warrior even when poisoned includes() would return true');
  assert.deepEqual(poisonedCalls, { includes: 0, every: 0 },
    'source-key, source-state, Burn tuple and class-kit checks must use indexed membership');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'includes'), originals.includes,
    'restore the exact Array.prototype.includes descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'every'), originals.every,
    'restore the exact Array.prototype.every descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '0'), originalZero,
    'restore the exact inherited numeric-index descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'length'), originalArrayLengthDescriptor,
    'restore Array.prototype length after restoring the numeric-index descriptor');
}

// The exported combatant validator and stochastic runtime factory are
// public Native entrypoints too. Keep their role/cycle and numeric gates
// independent of mutable Array methods and Number predicates.
{
  const originalIncludes = Object.getOwnPropertyDescriptor(Array.prototype, 'includes');
  const originalEvery = Object.getOwnPropertyDescriptor(Array.prototype, 'every');
  const originalInteger = Object.getOwnPropertyDescriptor(Number, 'isInteger');
  const poisonedCalls = { includes: 0, every: 0, isInteger: 0 };
      const malformedShieldActor = effects.makeCombatant({
        id: 'native-integer-poison-probe', side: 'ally', class: 'Cleric',
        hp: 1000, maxHP: 1000, tokens: 10, tokensMax: 40,
        resource: 0, resourceMax: 100, advancedResourceName: 'Grace'
      });
      malformedShieldActor.chaosMarks = 0;
      for (const field of [
        'attackCore', 'attackEquipment', 'petAttackContribution',
        'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw'
      ]) malformedShieldActor[field] = 0;
      malformedShieldActor.reviveShieldAmount = 0;
      malformedShieldActor.reviveShieldTurns = 1.5;
  
  const trap = new Proxy({}, {
    ownKeys() {
      Object.defineProperty(Array.prototype, 'includes', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCalls.includes += 1; return true; }
      });
      Object.defineProperty(Array.prototype, 'every', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCalls.every += 1; return true; }
      });
      Object.defineProperty(Number, 'isInteger', {
        configurable: true, enumerable: false, writable: true,
        value() { poisonedCalls.isInteger += 1; return true; }
      });
      return [];
    }
  });
  let validatorError = null;
  let runtimeError = null;
  let shieldError = null;
  try {
    Reflect.ownKeys(trap);
    try {
      NativeTransition.validateNativeCombatant({}, 'role-poison-probe', { role: 'unsupported' });
    } catch (error) {
      validatorError = error;
    }
    try {
      NativeTransition.createNativeStochasticSearchRuntime({
        cycleEligibility: 'unsupported',
        advanceState() {}
      });
    } catch (error) {
      runtimeError = error;
    }
    try {
      NativeTransition.validateNativeCombatant(
        malformedShieldActor, 'integer-poison-probe', { role: 'attacker' }
      );
    } catch (error) {
      shieldError = error;
    }
  } finally {
    Object.defineProperty(Array.prototype, 'includes', originalIncludes);
    Object.defineProperty(Array.prototype, 'every', originalEvery);
    Object.defineProperty(Number, 'isInteger', originalInteger);
  }
  assert.match(validatorError?.message || '', /unsupported native combatant validation role/,
    'the exported validator must reject an unsupported role while includes is poisoned');
  assert.match(runtimeError?.message || '', /requires explicit cycleEligibility/,
    'the exported runtime must reject unsupported cycle eligibility while includes is poisoned');
  assert.equal(shieldError?.code, 'STRATEGY_COMBAT_SHIELD_INPUT_INVALID',
    'the exported validator must reject a fractional Revive clock while Number.isInteger is poisoned');
  assert.deepEqual(poisonedCalls, { includes: 0, every: 0, isInteger: 0 },
    'public Native validation entrypoints must not call poisoned Array or Number predicates');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'includes'), originalIncludes);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'every'), originalEvery);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isInteger'), originalInteger);
}

// Native mechanic validation must not be suppressible by an Object.entries
// replacement installed from a later-row caller Proxy trap. The field type
// schema is a fixed module-owned contract, so every supplied Stun/Burn value
// is still checked by bounded descriptor reads.
{
  const roster = makeRoster();
  roster[0].chaosMarks = 0;
  roster[0].stunTurns = -1;
  const originalLaterRow = roster[1];
  const originalEntries = Object.getOwnPropertyDescriptor(Object, 'entries');
  let ownKeysCalls = 0;
  let poisonedEntriesCalls = 0;
  let resolverCalls = 0;
  let failure = null;
  roster[1] = new Proxy(originalLaterRow, {
    ownKeys(target) {
      ownKeysCalls += 1;
      Object.defineProperty(Object, 'entries', {
        configurable: true,
        enumerable: false,
        writable: true,
        value() {
          poisonedEntriesCalls += 1;
          return [];
        }
      });
      return Reflect.ownKeys(target);
    }
  });
  try {
    const transition = NativeTransition.createNativeActionTransition({
      actionResolvers: {
        'Native Object.entries Poison Probe': ({ state }) => {
          resolverCalls += 1;
          return { afterState: state, mutations: [], uncertainty: [] };
        }
      }
    });
    const suppliedAction = action();
    suppliedAction.skill = { name: 'Native Object.entries Poison Probe', kind: 'support' };
    transition(roster, suppliedAction, {
      rng: new RandomStream(868),
      eventKey: 'native-mechanic-object-entries-poison'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Object, 'entries', originalEntries);
    roster[1] = originalLaterRow;
  }
  assert.ok(ownKeysCalls > 0, 'later-row ownKeys trap must execute before mechanic validation');
  assert.equal(poisonedEntriesCalls, 0,
    'Native mechanic field schema must not dispatch through poisoned Object.entries');
  assert.equal(failure?.code, 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID');
  assert.equal(failure?.field, 'stunTurns');
  assert.equal(failure?.reason, 'invalid_value',
    'a malformed own Stun value must be rejected even when Object.entries returns an empty array');
  assert.equal(resolverCalls, 0,
    'invalid mechanic state must be rejected before action resolver execution');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'entries'), originalEntries,
    'restore the exact Object.entries descriptor');
}

// Missing optional mechanic fields require a bounded prototype walk. The
// visited set is a fixed-depth array rather than mutable Set.prototype state;
// caller traps cannot replace Set.has/add and alter the missing/inherited result.
{
  const roster = makeRoster();
  roster[0].chaosMarks = 0;
  roster[0].burnActionPending = 1;
  const originalLaterRow = roster[1];
  const originals = {
    has: Object.getOwnPropertyDescriptor(Set.prototype, 'has'),
    add: Object.getOwnPropertyDescriptor(Set.prototype, 'add')
  };
  const poisonedCalls = { has: 0, add: 0 };
  let ownKeysCalls = 0;
  let resolverCalls = 0;
  let failure = null;
  roster[1] = new Proxy(originalLaterRow, {
    ownKeys(target) {
      ownKeysCalls += 1;
      for (const method of ['has', 'add']) {
        Object.defineProperty(Set.prototype, method, {
          configurable: true,
          enumerable: false,
          writable: true,
          value() {
            poisonedCalls[method] += 1;
            return method === 'has' ? false : this;
          }
        });
      }
      return Reflect.ownKeys(target);
    }
  });
  try {
    const transition = NativeTransition.createNativeActionTransition({
      actionResolvers: {
        'Native Set Poison Probe': ({ state }) => {
          resolverCalls += 1;
          return { afterState: state, mutations: [], uncertainty: [] };
        }
      }
    });
    const suppliedAction = action();
    suppliedAction.skill = { name: 'Native Set Poison Probe', kind: 'support' };
    transition(roster, suppliedAction, {
      rng: new RandomStream(869),
      eventKey: 'native-mechanic-set-poison'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Set.prototype, 'has', originals.has);
    Object.defineProperty(Set.prototype, 'add', originals.add);
    roster[1] = originalLaterRow;
  }
  assert.ok(ownKeysCalls > 0, 'later-row ownKeys trap must execute before optional-field validation');
  assert.equal(failure?.code, 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID');
  assert.equal(failure?.field, 'burnActionPending');
  assert.equal(failure?.reason, 'invalid_value',
    'invalid Burn data must be rejected after the bounded missing-field walk');
  assert.equal(resolverCalls, 0,
    'invalid Burn state must be rejected before the action resolver');
  assert.deepEqual(poisonedCalls, { has: 0, add: 0 },
    'bounded prototype walk must not call mutable Set methods');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Set.prototype, 'has'), originals.has);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Set.prototype, 'add'), originals.add);
}

// Exercise the Engine-owned Aegis graph clone directly. Both the participant
// roster and its nested Aegis ledger contain Array index zero; cloning must
// define those own slots without consulting the page's inherited setter.
{
  const protector = effects.makeCombatant({
    id: 'aegis-clone-protector', side: 'ally', class: 'Cleric',
    hp: 900, maxHP: 1000, tokens: 10, tokensMax: 40,
    resource: 0, resourceMax: 100, advancedResourceName: 'Grace'
  });
  const sparseCloneProbe = new Array(3);
  sparseCloneProbe[1] = 'middle';
  const recipient = effects.makeCombatant({
    id: 'aegis-clone-recipient', side: 'ally', class: 'Warrior',
    hp: 700, maxHP: 1000, tokens: 10, tokensMax: 40,
    resource: 0, resourceMax: 100, advancedResourceName: 'Rage',
    nestedCloneProbe: [{ values: ['alpha', 'beta'] }],
    sparseCloneProbe
  });
  effects.applyAegisProtection(recipient, protector);
  const source = [protector, recipient];
  const sourceLedger = recipient.aegisProtections;
  const sourceLink = sourceLedger[0];
  const originalZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayLengthDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'length');
  let setterCalls = 0;
  let cloned = null;
  let failure = null;

  try {
    Object.defineProperty(Array.prototype, '0', {
      configurable: true,
      enumerable: false,
      get() { return undefined; },
      set() { setterCalls += 1; }
    });
    cloned = effects.cloneAegisEngineOwnedCombatants(source);
  } catch (error) {
    failure = error;
  } finally {
    if (originalZero) Object.defineProperty(Array.prototype, '0', originalZero);
    else delete Array.prototype[0];
    Object.defineProperty(Array.prototype, 'length', originalArrayLengthDescriptor);
  }

  assert.equal(failure, null,
    'the direct Aegis Engine graph clone must survive a hostile inherited index setter');
  assert.equal(setterCalls, 0,
    'the outer participant array and nested Aegis ledger must use own-data index creation');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '0'), originalZero,
    'the direct clone regression restores the exact original numeric-index descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'length'), originalArrayLengthDescriptor,
    'the direct clone regression restores Array.prototype length as well as its index descriptor');
  assert.equal(Array.isArray(cloned), true);
  assert.equal(cloned.length, 2);
  assert.notEqual(cloned, source, 'the Engine owns a detached participant roster');
  assert.notEqual(cloned[0], protector, 'the protector record is detached');
  assert.notEqual(cloned[1], recipient, 'the recipient record is detached');
  assert.notEqual(cloned[1].aegisProtections, sourceLedger,
    'the nested Aegis ledger is detached from the caller graph');
  assert.notEqual(cloned[1].aegisProtections[0], sourceLink,
    'the nested Aegis link record is detached from the caller graph');
  assert.equal(cloned[1].aegisProtections.length, 1);
  assert.equal(cloned[1].aegisProtections[0].protectorId, protector.id);
  assert.equal(cloned[1].aegisProtections[0].actionsRemaining, 1);
  assert.deepEqual(cloned[1].nestedCloneProbe, [{ values: ['alpha', 'beta'] }],
    'ordinary nested record/array values retain their shape and order');
  assert.equal(cloned[1].sparseCloneProbe.length, 3,
    'sparse nested arrays retain their exact source length');
  assert.equal(Object.prototype.hasOwnProperty.call(cloned[1].sparseCloneProbe, '0'), false,
    'a leading hole remains a hole rather than inheriting or materializing index zero');
  assert.equal(Object.prototype.hasOwnProperty.call(cloned[1].sparseCloneProbe, '1'), true);
  assert.equal(cloned[1].sparseCloneProbe[1], 'middle');
  assert.equal(Object.prototype.hasOwnProperty.call(cloned[1].sparseCloneProbe, '2'), false,
    'a trailing hole remains a hole');
  assert.equal(JSON.stringify(cloned[1].sparseCloneProbe), '[null,"middle",null]',
    'sparse array JSON identity remains byte-compatible');
  assert.doesNotThrow(() => effects.validateAegisProtectionState(cloned[1]),
    'the cloned recipient carries a valid Engine-owned Aegis ledger');
}


// Resolver callbacks execute in the same realm as the Native bridge. Capture
// settlement intrinsics before invoking any caller-owned resolver so its
// mutation of Reflect/Math cannot change the debit/gain or rollback contract.
{
  const original = {
    reflectSet: Object.getOwnPropertyDescriptor(Reflect, 'set'),
    mathMin: Object.getOwnPropertyDescriptor(Math, 'min'),
    mathMax: Object.getOwnPropertyDescriptor(Math, 'max')
  };
  const roster = makeRoster();
  const supplied = action();
  supplied.tokenTransition.gain = 100;
  let resolverCalls = 0;
  const resolver = ({ state }) => {
    const afterState = state.slice();
    resolverCalls += 1;
    Object.defineProperty(Reflect, 'set', {
      ...original.reflectSet,
      value() { throw new Error('ambient Reflect.set must not control Native settlement'); }
    });
    Object.defineProperty(Math, 'min', {
      ...original.mathMin,
      value() { return -999; }
    });
    Object.defineProperty(Math, 'max', {
      ...original.mathMax,
      value() { return 999; }
    });
    return { afterState, mutations: [], uncertainty: [] };
  };
  const transition = NativeTransition.createNativeActionTransition({
    actionResolvers: { Heal: resolver },
    publicEventProjector: ({ tokenResult }) => [{
      type: 'captured-token-intrinsics',
      after: tokenResult.after,
      appliedGain: tokenResult.appliedGain,
      overflow: tokenResult.overflow
    }]
  });
  let result = null;
  try {
    result = transition(roster, supplied, {
      rng: new RandomStream(770),
      eventKey: 'native-token-captured-math-and-set-intrinsics'
    });
  } finally {
    Object.defineProperty(Reflect, 'set', original.reflectSet);
    Object.defineProperty(Math, 'min', original.mathMin);
    Object.defineProperty(Math, 'max', original.mathMax);
  }
  assert.equal(resolverCalls, 1);
  assert.equal(result.afterState[0].tokens, 40,
    'captured Math.min must enforce the declared token cap after resolver code poisons Math.min');
  assert.equal(result.afterState[0].tokensMax, 40);
  assert.deepEqual(result.events, [{
    type: 'captured-token-intrinsics',
    after: 40,
    appliedGain: 35,
    overflow: 65
  }], 'captured Math.max must preserve exact overflow accounting');
  assert.equal(roster[0].tokens, 10,
    'same-realm intrinsic poisoning must not mutate the caller-owned source roster');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Reflect, 'set'), original.reflectSet);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Math, 'min'), original.mathMin);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Math, 'max'), original.mathMax);
}

// The failed settlement path must also use the pre-captured define/delete
// operations. This Proxy creates a side-effect maximum during the token write,
// then acknowledges (but discards) the expected cap write so rollback must
// delete the originally-absent maximum and restore the original token value.
{
  const nativeReflectSet = Reflect.set;
  const nativeReflectDefine = Reflect.defineProperty;
  const nativeReflectDelete = Reflect.deleteProperty;
  const original = {
    reflectSet: Object.getOwnPropertyDescriptor(Reflect, 'set'),
    reflectDefine: Object.getOwnPropertyDescriptor(Reflect, 'defineProperty'),
    reflectDelete: Object.getOwnPropertyDescriptor(Reflect, 'deleteProperty')
  };
  const roster = makeRoster();
  delete roster[0].tokensMax;
  const beforeTokens = Object.getOwnPropertyDescriptor(roster[0], 'tokens');
  let rawActor = null;
  let deleteCalls = 0;
  let resolverCalls = 0;
  const resolver = ({ state }) => {
    const afterState = state.slice();
    rawActor = state[0];
    const proxyActor = new Proxy(rawActor, {
      set(target, field, value) {
        if (field === 'tokens') {
          nativeReflectSet(target, field, value, target);
          nativeReflectDefine(target, 'tokensMax', {
            value: 39, writable: true, enumerable: true, configurable: true
          });
          return true;
        }
        return nativeReflectSet(target, field, value, target);
      },
      defineProperty(target, field, descriptor) {
        if (field === 'tokensMax' && descriptor?.value === 40) return true;
        return nativeReflectDefine(target, field, descriptor);
      },
      deleteProperty(target, field) {
        if (field === 'tokensMax') deleteCalls += 1;
        return nativeReflectDelete(target, field);
      }
    });
    afterState[0] = proxyActor;
    resolverCalls += 1;
    Object.defineProperty(Reflect, 'set', {
      ...original.reflectSet,
      value() { throw new Error('ambient Reflect.set must not control Native rollback'); }
    });
    Object.defineProperty(Reflect, 'defineProperty', {
      ...original.reflectDefine,
      value() { throw new Error('ambient Reflect.defineProperty must not control Native rollback'); }
    });
    Object.defineProperty(Reflect, 'deleteProperty', {
      ...original.reflectDelete,
      value() { throw new Error('ambient Reflect.deleteProperty must not control Native rollback'); }
    });
    return { afterState, mutations: [], uncertainty: [] };
  };
  const transition = transitionWith(resolver);
  let failure = null;
  try {
    transition(roster, action(), {
      rng: new RandomStream(771),
      eventKey: 'native-token-captured-rollback-intrinsics'
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Reflect, 'set', original.reflectSet);
    Object.defineProperty(Reflect, 'defineProperty', original.reflectDefine);
    Object.defineProperty(Reflect, 'deleteProperty', original.reflectDelete);
  }
  assert.equal(resolverCalls, 1);
  assert.equal(failure?.code, 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED',
    'a rejected alias commit remains a typed write failure after intrinsic poisoning');
  assert.equal(failure?.field, 'tokensMax');
  assert.equal(failure?.reason, 'postcondition_mismatch');
  assert.equal(deleteCalls, 1,
    'rollback must delete the side-effect alias through the captured Reflect.deleteProperty');
  assert.deepEqual(Object.getOwnPropertyDescriptor(rawActor, 'tokens'), beforeTokens,
    'rollback must restore the exact pre-action tokens descriptor');
  assert.equal(Object.prototype.hasOwnProperty.call(rawActor, 'tokensMax'), false,
    'rollback must remove the side-effect maximum that was absent before settlement');
  assert.equal(roster[0].tokens, 10,
    'the caller-owned root is unchanged after the failed transaction');
  assert.equal(Object.prototype.hasOwnProperty.call(roster[0], 'tokensMax'), false);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Reflect, 'set'), original.reflectSet);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Reflect, 'defineProperty'), original.reflectDefine);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Reflect, 'deleteProperty'), original.reflectDelete);
}


//
// R244 carries Frostfire ledger knownness as a separate own-data field,
// not as an extension of the strict R246 Stun/Burn sourceFieldStates tuple.
//
{
  const baseline = transitionWith(noMutationResolver)(makeRoster(), action(), {
    rng: new RandomStream(772),
    eventKey: 'native-token-ledger-frostfire-field-state'
  });
  const roster = makeRoster();
  const target = roster[1];
  target.sourceFieldStates = {
    chaosMarks: 'number_zero',
    stunTurns: 'number_zero',
    burnTurns: 'number_zero',
    burnDamagePenaltyActive: 'boolean_false',
    burnActionPending: 'boolean_false'
  };
  target.frostfireEffectsFieldState = 'absent';
  const result = transitionWith(noMutationResolver)(roster, action(), {
    rng: new RandomStream(772),
    eventKey: 'native-token-ledger-frostfire-field-state'
  });
  assert.equal(result.afterState[1].frostfireEffectsFieldState, 'absent',
    'Native snapshots preserve the separate optional Frostfire ledger-knownness field');
  assert.equal(result.afterState[0].tokens, baseline.afterState[0].tokens,
    'the additional optional field must not change the same transaction token settlement');
  assert.equal(result.afterState[0].tokens, 9,
    'the independent 5-cost / 4-gain contract settles the owner from 10 to 9 tokens');
}

{
  const roster = makeRoster();
  roster[1].sourceFieldStates = {
    chaosMarks: 'number_zero',
    stunTurns: 'number_zero',
    burnTurns: 'number_zero',
    burnDamagePenaltyActive: 'boolean_false',
    burnActionPending: 'boolean_false',
    unexpectedMechanicLedger: 'nonempty_array'
  };
  let resolverCalls = 0;
  const transition = transitionWith(({ state }) => {
    resolverCalls += 1;
    return noMutationResolver({ state });
  });
  assert.throws(() => transition(roster, action(), {
    rng: new RandomStream(773),
    eventKey: 'native-token-ledger-unknown-source-tag'
  }), error => error?.code === 'STRATEGY_NATIVE_MECHANIC_STATE_INVALID'
    && error.field === 'sourceFieldStates'
    && error.reason === 'unknown_member',
  'the Native source-field schema must continue rejecting unregistered provenance tags');
  assert.equal(resolverCalls, 0,
    'unknown source-field tags fail before resolver invocation or token settlement');
  assert.equal(roster[0].tokens, 10,
    'a rejected unknown source-field tag leaves the caller-owned roster unchanged');
}

// Native resolver composition can run after a caller-owned Proxy callback in
// the current-viewer request path. Its final frozen resolver table must not
// dispatch through ambient Object.freeze after that callback poisons the page
// realm; preserve the captured defaults and caller override without weakening
// the resolver own-data boundary.
{
  const NativeObject = Object;
  const nativeDefineProperty = Object.defineProperty;
  const nativeReflectOwnKeys = Reflect.ownKeys;
  const originalFreezeDescriptor = Object.getOwnPropertyDescriptor(Object, 'freeze');
  let poisonTriggered = false;
  let poisonedFreezeCalls = 0;
  let composed = null;
  let failure = null;
  const override = function nativeFreezePoisonProbeResolver({ state }) {
    return { afterState: state.slice(), mutations: [], uncertainty: [] };
  };
  const resolverOverrides = new Proxy({ Heal: override }, {
    ownKeys(target) {
      if (!poisonTriggered) {
        poisonTriggered = true;
        nativeDefineProperty(NativeObject, 'freeze', {
          ...originalFreezeDescriptor,
          value() {
            poisonedFreezeCalls += 1;
            throw new Error('ambient Object.freeze must not control post-Proxy resolver composition');
          }
        });
      }
      return nativeReflectOwnKeys(target);
    }
  });
  try {
    composed = NativeTransition.composeCaptureBackedActionResolvers(resolverOverrides);
  } catch (error) {
    failure = error;
  } finally {
    nativeDefineProperty(NativeObject, 'freeze', originalFreezeDescriptor);
  }
  assert.equal(poisonTriggered, true,
    'caller-owned resolver ownKeys callback must poison ambient Object.freeze during composition');
  assert.equal(poisonedFreezeCalls, 0,
    'Native resolver composition must use the captured freeze intrinsic after Proxy callbacks');
  assert.equal(failure, null,
    'the captured freeze intrinsic must preserve a valid resolver override after hostile reflection');
  assert.ok(composed);
  assert.equal(Object.getPrototypeOf(composed), null,
    'the resolver table must retain its null-prototype boundary');
  assert.equal(Object.isFrozen(composed), true,
    'the composed resolver table must remain frozen');
  assert.equal(composed.Heal, override,
    'a valid own-data resolver override must survive the hostile reflection callback');
  assert.equal(typeof composed.Revive, 'function',
    'the captured Revive resolver must remain installed');
  assert.equal(typeof composed['Sanctified Breach'], 'function',
    'the captured Sanctified Breach resolver must remain installed');
}

// The token ledger is intentionally revalidated through its deferred
// own-descriptor read set after the action snapshot. A descriptor callback in
// that read set may poison the page global before validateTokenTransition()
// freezes its prepared token receipt; that receipt must use the same captured
// intrinsic as resolver composition.
{
  const NativeObject = Object;
  const nativeDefineProperty = Object.defineProperty;
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalFreezeDescriptor = Object.getOwnPropertyDescriptor(Object, 'freeze');
  const roster = makeRoster();
  const supplied = action();
  let poisonTriggered = false;
  let poisonedFreezeCalls = 0;
  let result = null;
  let failure = null;
  supplied.tokenTransition = new Proxy(supplied.tokenTransition, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'cost' && !poisonTriggered) {
        poisonTriggered = true;
        nativeDefineProperty(NativeObject, 'freeze', {
          ...originalFreezeDescriptor,
          value() {
            poisonedFreezeCalls += 1;
            throw new Error('ambient Object.freeze must not control prepared token receipt freezing');
          }
        });
      }
      return nativeGetOwnPropertyDescriptor(target, field);
    }
  });
  try {
    result = transitionWith(noMutationResolver)(roster, supplied, {
      rng: new RandomStream(874),
      eventKey: 'native-token-prepared-receipt-freeze-poison'
    });
  } catch (error) {
    failure = error;
  } finally {
    nativeDefineProperty(NativeObject, 'freeze', originalFreezeDescriptor);
  }
  assert.equal(poisonTriggered, true,
    'the deferred token ledger descriptor callback must poison ambient Object.freeze');
  assert.equal(poisonedFreezeCalls, 0,
    'Native token receipt freezing must use the captured intrinsic after descriptor callbacks');
  assert.equal(failure, null,
    'the captured freeze intrinsic must preserve valid Native token settlement after hostile reflection');
  assert.ok(result);
  assert.equal(result.afterState[0].tokens, 9,
    'the existing 5-cost / 4-gain settlement remains exact after the hostile callback');
  assert.equal(roster[0].tokens, 10,
    'the hostile token descriptor callback cannot mutate the caller-owned source roster');
}

console.log('Native token ledger settlement own-data transaction contract passed.');
