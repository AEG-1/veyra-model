'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const Ensemble = global.__require('src/strategy/opponent_policy_ensemble.js');
const LiveHypothesis = global.__require('src/strategy/live_hypothesis_decision.js');
const MechanicsR824 = global.__require('src/strategy/strategic_mechanics_r824_continuation_consumer.js');
const SkillRules = global.__require('src/core/skill_rules.js');
const NativeActionCatalog = global.__require('src/actions/native_action_catalog.js');

// Keep routine model CI focused on a representative paired grid. The full
// 64-cell comparison and 256-cell capacity stress remain available through
// the explicit --extended-scale-benchmark command.
const RUN_R824_EXTENDED_SCALE_BENCHMARK = process.argv.includes('--extended-scale-benchmark');
assert.equal(
  require('../package.json').scripts['benchmark:r824-consumer-scale'],
  'npm run build:refresh && node tests/strategic-mechanics-r824-continuation-consumer.cjs --extended-scale-benchmark',
  'the complete R824 consumer capacity benchmark must remain explicitly runnable'
);

const actorId = 'ally-paladin-1';
const rootSkill = 'Slash';
const responseSkill = 'Judgment Bash';
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic R824 mechanics/state/policy grid; not source legality, actor-state or server-permission evidence';
const DIGEST = char => String(char).repeat(64);

function fighter(id, side, position, attackEquipment, hp, defenseCore = 5) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: 'Paladin',
    position,
    hp,
    maxHP: Math.max(100, hp),
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: 'Oath',
    resource: 100,
    resourceMax: 100,
    armorPenBuff: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    attackCore: 10000,
    attackEquipment,
    petAttackContribution: 0,
    defenseCore,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  // R244 sidecar is observation metadata, independent of the simulator-owned
  // Frostfire ledger. This synthetic row explicitly supplies no source field.
  unit.frostfireEffectsFieldState = 'absent';
  return unit;
}

function makeBaseScenario() {
  const initialState = [];
  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    const allyId = 'ally-paladin-' + position;
    const enemyId = 'enemy-paladin-' + position;
    // Keep the complete 5v5 roster alive at the source root while making
    // combat terminal reachable inside the fixed 32-action continuation.
    // Teammates and enemies use a bounded HP pool; the controlled actor gets
    // extra survival margin so the root decision recurs after the first cycle.
    const allyHp = position === 1 ? 1000000 : 300000;
    const enemyHp = 75000;
    const defenseCore = 25000;
    initialState.push(fighter(allyId, 'ally', position, 0, allyHp, defenseCore));
    initialState.push(fighter(enemyId, 'enemy', position, 0, enemyHp, defenseCore));
    initiativeOrder.push(allyId, enemyId);
  }
  return {
    scenarioId: 'r824-mechanics-base',
    sourceMatchId: 'r824-synthetic-match-mechanics',
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82401,
    initialActorId: actorId,
    initiativeOrder,
    initialStateCluster: 'r824-synthetic-mechanics-cluster',
    syntheticOnly: true,
    initialState
  };
}

const baseScenario = makeBaseScenario();
{
  for (const policy of ['discard_residual', 'retain_as_generic_shield']) {
    const world = structuredClone(baseScenario);
    world.manaShieldResidualExpiryPolicy = policy;
    assert.doesNotThrow(() => Runner.validateScenario(world, 0),
      'R824 accepts each explicit residual-expiry hypothesis on synthetic worlds');
  }

  const unsupported = structuredClone(baseScenario);
  unsupported.manaShieldResidualExpiryPolicy = 'refresh_forever';
  assert.throws(() => Runner.validateScenario(unsupported, 0),
    /manaShieldResidualExpiryPolicy must be discard_residual, retain_as_generic_shield, or null/);

  const sourceBacked = structuredClone(baseScenario);
  sourceBacked.syntheticOnly = false;
  sourceBacked.sourceEvidenceRef = 'fixture://r824/mana-residual-source-unresolved';
  sourceBacked.initialStateEvidenceRef = 'fixture://r824/mana-residual-initial-state';
  sourceBacked.sourceEvidenceSha256 = DIGEST('c');
  sourceBacked.manaShieldResidualExpiryPolicy = 'discard_residual';
  assert.throws(() => Runner.validateScenario(sourceBacked, 0),
    /hypotheses are allowed only for syntheticOnly scenarios/,
    'an unresolved Mana Shield assumption cannot alter a source-backed scenario');
}
// R244 raw pet-defense provenance is an optional own-data numeric field in
// the R824 schema: absence remains distinct from an explicit zero, while
// malformed, accessor-backed and inherited values are rejected without reads.
{
  const absent = structuredClone(baseScenario);
  delete absent.initialState[0].petDefenseRaw;
  assert.doesNotThrow(() => Runner.validateScenario(absent, 0),
    'absence of optional raw pet-defense state remains valid');
  assert.equal(Object.hasOwn(absent.initialState[0], 'petDefenseRaw'), false,
    'validation preserves absence rather than filling in zero');

  const explicitZero = structuredClone(baseScenario);
  explicitZero.initialState[0].petDefenseRaw = 0;
  assert.doesNotThrow(() => Runner.validateScenario(explicitZero, 0),
    'explicit own-data zero remains distinct from absent raw pet-defense state');
  assert.equal(Object.hasOwn(explicitZero.initialState[0], 'petDefenseRaw'), true);
  assert.equal(explicitZero.initialState[0].petDefenseRaw, 0,
    'validation preserves explicit zero as an own data value');

  let getterCalls = 0;
  const accessor = structuredClone(baseScenario);
  Object.defineProperty(accessor.initialState[0], 'petDefenseRaw', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      return 0;
    }
  });
  assert.throws(() => Runner.validateScenario(accessor, 0),
    /petDefenseRaw must be an own enumerable nonnegative finite-number data property/,
    'accessor-backed optional raw pet defense is rejected');
  assert.equal(getterCalls, 0,
    'optional pet-defense validation never invokes an accessor');

  const nonEnumerable = structuredClone(baseScenario);
  Object.defineProperty(nonEnumerable.initialState[0], 'petDefenseRaw', {
    value: 0, enumerable: false, configurable: true
  });
  assert.throws(() => Runner.validateScenario(nonEnumerable, 0),
    /petDefenseRaw must be an own enumerable nonnegative finite-number data property/,
    'non-enumerable raw pet-defense values are not source-owned state');

  const inherited = structuredClone(baseScenario);
  const inheritedUnit = inherited.initialState[0];
  delete inheritedUnit.petDefenseRaw;
  Object.setPrototypeOf(inheritedUnit, Object.create(Object.prototype, {
    petDefenseRaw: { value: 0, enumerable: true, configurable: true }
  }));
  assert.throws(() => Runner.validateScenario(inherited, 0),
    /petDefenseRaw must not be inherited/,
    'inherited raw pet defense cannot satisfy an optional source channel');

  for (const value of [NaN, -1, '0', null]) {
    const malformed = structuredClone(baseScenario);
    malformed.initialState[0].petDefenseRaw = value;
    assert.throws(() => Runner.validateScenario(malformed, 0),
      /petDefenseRaw must be an own enumerable nonnegative finite-number data property/,
      'malformed optional raw pet-defense value is rejected: ' + String(value));
  }
}

// A raw-pet-defense descriptor trap cannot poison the reflection and Set
// operations that the validator needs after inspecting caller-owned state.
{
  const scenario = structuredClone(baseScenario);
  const row = scenario.initialState[0];
  delete row.petDefenseRaw;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalDefineProperty = Object.defineProperty;
  const originalGetPrototypeDescriptor =
    originalGetOwnPropertyDescriptor(Object, 'getPrototypeOf');
  const originalSetHasDescriptor =
    originalGetOwnPropertyDescriptor(Set.prototype, 'has');
  let descriptorTrapCalls = 0;
  let poisonedPrototypeCalls = 0;
  let poisonedSetHasCalls = 0;
  scenario.initialState[0] = new Proxy(row, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'petDefenseRaw') {
        descriptorTrapCalls += 1;
        originalDefineProperty(Object, 'getPrototypeOf', {
          ...originalGetPrototypeDescriptor,
          value() {
            poisonedPrototypeCalls += 1;
            throw new Error('replacement Object.getPrototypeOf must never run');
          }
        });
        originalDefineProperty(Set.prototype, 'has', {
          ...originalSetHasDescriptor,
          value() {
            poisonedSetHasCalls += 1;
            throw new Error('replacement Set.prototype.has must never run');
          }
        });
      }
      return originalGetOwnPropertyDescriptor(target, field);
    }
  });
  try {
    assert.throws(
      () => Runner.validateScenario(scenario, 0),
      error => error instanceof TypeError
        && /combatants\[0\]\.petDefenseRaw changed validation intrinsics/.test(error.message),
      'a raw-defense descriptor callback that changes validation intrinsics must fail closed'
    );
    assert.equal(descriptorTrapCalls, 1);
    assert.equal(poisonedPrototypeCalls, 0,
      'validation must not invoke replaced Object.getPrototypeOf');
    assert.equal(poisonedSetHasCalls, 0,
      'validation must not invoke replaced Set.prototype.has');
  } finally {
    originalDefineProperty(Object, 'getPrototypeOf', originalGetPrototypeDescriptor);
    originalDefineProperty(Set.prototype, 'has', originalSetHasDescriptor);
  }
}

assert.equal(baseScenario.initialState.length, 10,
  'the R824 continuation fixture must retain the complete 5v5 roster');
assert.ok(baseScenario.initialState.every(unit =>
  unit.alive === true && unit.hp > 0 && unit.defenseCore === 25000
    && unit.maxHP === (unit.id === actorId ? 1000000
      : unit.side === 'ally' ? 300000 : 75000)),
  'all ten combatants must start alive with bounded HP and durable test-only defense');
assert.equal(baseScenario.initialState.filter(unit => unit.side === 'ally').length, 5);
assert.equal(baseScenario.initialState.filter(unit => unit.side === 'enemy').length, 5);

// R244 Frostfire knownness is a separate observational sidecar. It must be
// preserved and validated independently of the strict timed-effect ledger.
{
  const explicitEmpty = structuredClone(baseScenario);
  explicitEmpty.initialState[0].frostfireEffectsFieldState = 'empty_array';
  assert.doesNotThrow(() => Runner.validateScenario(explicitEmpty, 0),
    'an explicit source empty-array state agrees with the simulator-owned empty Frostfire ledger');

  const absentWithLedger = structuredClone(baseScenario);
  absentWithLedger.initialState[0].frostfireEffects = [{
    remainingDamage: 10, turnsRemaining: 1, totalDamage: 10, turns: 2
  }];
  assert.doesNotThrow(() => Runner.validateScenario(absentWithLedger, 0),
    'an R244 absent source label is retained while a simulator hypothesis adds an active Frostfire ledger');

  const presentWithoutLedger = structuredClone(baseScenario);
  presentWithoutLedger.initialState[0].frostfireEffectsFieldState = 'nonempty_array';
  assert.doesNotThrow(() => Runner.validateScenario(presentWithoutLedger, 0),
    'R244 source-knownness remains provenance metadata even when a simulator world chooses a different ledger');

  const uninspectableSource = structuredClone(baseScenario);
  uninspectableSource.initialState[0].frostfireEffectsFieldState = 'uninspectable';
  assert.doesNotThrow(() => Runner.validateScenario(uninspectableSource, 0),
    'uninspectable source knownness is preserved without becoming a deterministic ledger gate');

  const malformedSource = structuredClone(baseScenario);
  malformedSource.initialState[0].frostfireEffectsFieldState = 'not-a-source-state';
  assert.throws(() => Runner.validateScenario(malformedSource, 0),
    /is not a recognized R244 source state/,
    'unknown metadata labels remain invalid rather than being silently accepted');

  let getterCalls = 0;
  const accessorSidecar = structuredClone(baseScenario);
  delete accessorSidecar.initialState[0].frostfireEffectsFieldState;
  Object.defineProperty(accessorSidecar.initialState[0], 'frostfireEffectsFieldState', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 'absent';
    }
  });
  assert.throws(() => Runner.validateScenario(accessorSidecar, 0),
    /frostfireEffectsFieldState must be an own enumerable data property/,
  'R824 must reject accessor-backed Frostfire source-state metadata');
  assert.equal(getterCalls, 0,
    'R824 must inspect the Frostfire sidecar descriptor without invoking its getter');

  const nonEnumerableSidecar = structuredClone(baseScenario);
  Object.defineProperty(nonEnumerableSidecar.initialState[0], 'frostfireEffectsFieldState', {
    value: 'absent', enumerable: false, configurable: true
  });
  assert.throws(() => Runner.validateScenario(nonEnumerableSidecar, 0),
    /frostfireEffectsFieldState must be an own enumerable data property/,
  'R824 must reject non-enumerable Frostfire absence metadata');

  const inheritedSidecar = structuredClone(baseScenario);
  const inheritedRow = inheritedSidecar.initialState[0];
  delete inheritedRow.frostfireEffectsFieldState;
  Object.setPrototypeOf(inheritedRow, Object.create(Object.prototype, {
    frostfireEffectsFieldState: {
      value: 'absent', enumerable: true, configurable: true
    }
  }));
  assert.throws(() => Runner.validateScenario(inheritedSidecar, 0),
    /frostfireEffectsFieldState must be an own enumerable data property/,
  'R824 must not accept an inherited Frostfire absence marker');
}

const nativeEmptyActionDescriptorReadCounts = [];

function createNativeEmptyIssuedActionSet(roster, actorId, decisionContext = {}) {
  const catalog = structuredClone(SkillRules.skillBook());
  // The fixture exposes one complete Paladin skill inventory. NativeActionCatalog
  // itself records the explicit cooldown exclusion and issues the empty set.
  catalog.kits.Paladin = [rootSkill];
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog,
    requireRuntimeSkillInventory: true,
    runtimeSkillInventoryProviderId: 'r824-test-native-empty-inventory',
    runtimeSkillInventoryProviderConfigHash: DIGEST('a'),
    requireDecisionBindingEcho: true,
    runtimeSkillInventoryProvider() {
      return {
        complete: true,
        evidence: FIXTURE_EVIDENCE,
        skillNames: [rootSkill]
      };
    },
    availabilityProvider({ context }) {
      const evidence = FIXTURE_EVIDENCE;
      return {
        status: 'unavailable',
        evidence,
        gates: {
          cooldown: {
            status: 'blocked',
            evidence,
            reason: 'the synthetic Native fixture explicitly blocks Slash cooldown'
          },
          charges: { status: 'satisfied', evidence },
          ultimateReadiness: { status: 'not_applicable', evidence },
          resourceReadiness: { status: 'satisfied', evidence },
          statusRestrictions: { status: 'satisfied', evidence },
          modeRestrictions: { status: 'satisfied', evidence },
          skillSpecificRestrictions: { status: 'satisfied', evidence }
        },
        decisionBinding: context.runtimeProviderCallbackBinding
      };
    },
    targetProvider() {
      throw new Error('a blocked Native action must not invoke targetProvider');
    },
    actionEnvelopeProvider() {
      throw new Error('a blocked Native action must not invoke actionEnvelopeProvider');
    }
  });
  const actions = provider(roster, actorId, decisionContext);
  assert.equal(actions.length, 0,
    'the maintained Native provider must issue a genuine empty array after explicit cooldown exclusion');
  const issuedMetadataDescriptor = Object.getOwnPropertyDescriptor(actions, '_nativeDecisionMetadata');
  assert.ok(issuedMetadataDescriptor && NativeActionCatalog.verifyNativeDecisionMetadataForIssuedActionSet(
    actions, issuedMetadataDescriptor.value
  ), 'the exact array must pass the NativeActionCatalog module-private issuer verifier');
  return actions;
}

function createLegalActionsProvider({
  enableRootPowerSlash = false,
  excludeRootTargetId = null,
  markUnresolvedTargetId = null,
  emptyRootCandidateSet = false,
  omitNativeEmptyMetadata = false,
  forgeNativeEmptyMetadata = false,
  swapNativeEmptyActionsOnSecondDescriptorRead = false
} = {}) {
  const declaredSkillNames = Runner.listCatalogAttackSkills('Paladin');
  const declaredNativeActionNames = Runner.listCatalogNativeActionSkills('Paladin');
  assert.ok(declaredSkillNames.includes(rootSkill));
  assert.ok(declaredSkillNames.includes(responseSkill));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'test_fixture_native_action_exclusion',
    reason: 'The synthetic R824 fixture exposes attack responses only.',
    evidence: FIXTURE_EVIDENCE
  }));

  return function legalActionsProvider(roster, currentActorId, decisionContext = {}) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R824 fixture received an unknown actor');
    const allLivingTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && unit.side !== actor.side
        && unit.alive === true
        && unit.hp > 0)
      .map(unit => String(unit.id))
      .sort();
    const isRootActor = String(currentActorId) === actorId;
    const eligibleTargetIds = allLivingTargetIds.filter(targetId =>
      !(isRootActor && excludeRootTargetId != null && targetId === excludeRootTargetId));
    const eligibleSet = new Set(eligibleTargetIds);
    const excludedUnits = roster
      .filter(unit => !eligibleSet.has(String(unit.id)))
      .map(unit => ({
        unitId: String(unit.id),
        reasonCode: isRootActor && String(unit.id) === excludeRootTargetId
          ? 'TEST_MECHANICS_WORLD_TARGET_REACH_GATE'
          : 'TEST_TARGET_NOT_LIVING',
        reason: isRootActor && String(unit.id) === excludeRootTargetId
          ? 'This synthetic mechanics world restricts the controlled root actor target reach.'
          : 'The target is defeated, vacant or on the same side.',
        evidence: FIXTURE_EVIDENCE
      }));
    const actionSkill = isRootActor ? rootSkill : responseSkill;
    const availableSkillNames = new Set(
      isRootActor && emptyRootCandidateSet === true ? [] : [actionSkill]
    );
    if (isRootActor && emptyRootCandidateSet !== true
        && eligibleTargetIds.length > 0 && enableRootPowerSlash === true) {
      availableSkillNames.add('Power Slash');
    }
    const excludedSkills = declaredSkillNames
      .filter(skillName => !availableSkillNames.has(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: isRootActor && skillName === 'Power Slash' && !enableRootPowerSlash
          ? 'TEST_MECHANICS_WORLD_CANDIDATE_GATE'
          : 'test_fixture_inventory_exclusion',
        reason: isRootActor && skillName === 'Power Slash' && !enableRootPowerSlash
          ? 'This synthetic mechanics world withholds the optional root Power Slash candidate.'
          : 'This actor fixture exposes only its selected synthetic attack slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const actions = [];
    for (const skillName of availableSkillNames) {
      const cost = SkillRules.getSkill(skillName).cost;
      for (const targetId of eligibleTargetIds) {
        actions.push({
          actionId: 'r824-joined-root:' + String(currentActorId) + ':' + skillName + ':' + targetId,
          actorId: String(currentActorId),
          skill: skillName,
          kind: 'atk',
          targetId,
          turnBonus: 1,
          ...(cost > 0 ? {
            tokenTransition: {
              cost,
              gain: 0,
              max: actor.tokensMax,
              costPhase: 'after_action',
              gainPhase: 'after_action',
              gainOnlyIfActorAlive: true
            },
            tokenTransitionEvidence: FIXTURE_EVIDENCE
          } : {}),
          ...(targetId === markUnresolvedTargetId && skillName === rootSkill ? {
            outcomeStatus: 'unresolved',
            outcomeReasonCode: 'TEST_UNRESOLVED_ROOT_OUTCOME',
            outcomeUnresolvedInputs: ['fixture.testMechanicsOutcome']
          } : {})
        });
      }
    }
    const provided = {
      complete: true,
      evidence: FIXTURE_EVIDENCE,
      coverage: {
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleTargetIds,
        excludedUnits,
        declaredSkillNames,
        skillNames: [...availableSkillNames],
        excludedSkills,
        unresolvedSkills: [],
        declaredNativeActionNames,
        nativeActionNames: [],
        excludedNativeActions,
        unresolvedNativeActions: [],
        nativeActionTargetCoverage: [],
        actionSetCompleteness: 'complete',
        trainingEligible: false,
        winProbabilityEligible: false,
        fixtureQualification: 'synthetic_test_only'
      },
      actions
    };
    if (isRootActor && emptyRootCandidateSet === true) {
      if (omitNativeEmptyMetadata === true) {
        provided.actions = [];
      } else if (swapNativeEmptyActionsOnSecondDescriptorRead === true) {
        const issuedActions = createNativeEmptyIssuedActionSet(
          roster, currentActorId, decisionContext
        );
        const copiedMetadataDescriptor =
          Object.getOwnPropertyDescriptor(issuedActions, '_nativeDecisionMetadata');
        const copiedMetadata = copiedMetadataDescriptor && copiedMetadataDescriptor.value;
        const forgedArray = [];
        Object.defineProperty(forgedArray, '_nativeDecisionMetadata', {
          value: copiedMetadata,
          enumerable: false,
          configurable: false,
          writable: false
        });
        const readState = { count: 0 };
        nativeEmptyActionDescriptorReadCounts.push(readState);
        const originalActionsDescriptor = Object.getOwnPropertyDescriptor(provided, 'actions');
        Object.defineProperty(provided, 'actions', {
          ...originalActionsDescriptor,
          value: issuedActions
        });
        return new Proxy(provided, {
          getOwnPropertyDescriptor(target, key) {
            const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
            if (key === 'actions' && descriptor) {
              readState.count += 1;
              if (readState.count === 2) return { ...descriptor, value: forgedArray };
            }
            return descriptor;
          }
        });
      } else if (forgeNativeEmptyMetadata === true) {
        const issuedActions = createNativeEmptyIssuedActionSet(
          roster, currentActorId, decisionContext
        );
        const copiedMetadataDescriptor =
          Object.getOwnPropertyDescriptor(issuedActions, '_nativeDecisionMetadata');
        const copiedMetadata = copiedMetadataDescriptor && copiedMetadataDescriptor.value;
        const callerArray = [];
        Object.defineProperty(callerArray, '_nativeDecisionMetadata', {
          value: copiedMetadata,
          enumerable: false,
          configurable: false,
          writable: false
        });
        provided.actions = callerArray;
      } else {
        provided.actions = createNativeEmptyIssuedActionSet(
          roster, currentActorId, decisionContext
        );
      }
    }
    return provided;
  };
}

const directNativeEmptyProvider = createLegalActionsProvider({
  emptyRootCandidateSet: true
});
const directNativeEmptyProvided = directNativeEmptyProvider(
  baseScenario.initialState,
  actorId,
  { decisionStateSha256: DIGEST('8') }
);
const directNativeEmptySummary = LiveHypothesis.summarizeExplicitNativeEmptyCandidateSetForTest(
  directNativeEmptyProvided.actions._nativeDecisionMetadata,
  actorId
);
const directNativeMetadata = directNativeEmptyProvided.actions._nativeDecisionMetadata;
const directNativeInventory = directNativeMetadata?.runtimeInventory;
const directNativeDecisionBinding = directNativeMetadata?.decisionBinding;
const directNativeBoundDisposition = directNativeMetadata?.skillDispositionReport?.find(row =>
  row.providerCallbackBindings?.availability);
assert.ok(directNativeBoundDisposition,
  'the Native empty-set fixture must include a concrete availability callback binding');
assert.equal(Object.isFrozen(directNativeMetadata), true);
assert.equal(Object.isFrozen(directNativeMetadata.runtimeInventory), true);
assert.equal(Object.isFrozen(directNativeMetadata.runtimeInventory.evidence), true);
assert.equal(Object.isFrozen(directNativeBoundDisposition), true);
assert.equal(Object.isFrozen(directNativeBoundDisposition.providerCallbackBindings), true,
  'callback binding container must be immutable after Native issuance');
assert.equal(Object.isFrozen(directNativeBoundDisposition.providerCallbackBindings.availability), true,
  'nested callback binding values must be immutable after Native issuance');
assert.throws(() => {
  directNativeBoundDisposition.providerCallbackBindings.availability.callbackKind = 'forged';
}, TypeError, 'a caller holding the genuine sidecar must not mutate nested callback proof');
assert.equal(directNativeEmptySummary.status, 'explicit_complete_native_empty_set',
  'the Native fixture sidecar must satisfy the maintained empty-set evidence contract: '
    + JSON.stringify({
      summary: directNativeEmptySummary,
      metadataPresent: directNativeMetadata != null,
      actorMatches: directNativeMetadata?.actorId === actorId,
      echoRequired: directNativeMetadata?.providerCallbackBindingEchoRequired === true,
      metadataKeyMatches: directNativeMetadata?.decisionKey === directNativeDecisionBinding?.decisionKey,
      evidenceComplete: directNativeInventory?.evidence?.complete === true,
      inventoryActorMatches: directNativeInventory?.evidence?.actorId === actorId,
      inventoryKeyMatches: directNativeInventory?.evidence?.decisionKey === directNativeDecisionBinding?.decisionKey,
      inventoryMode: directNativeInventory?.mode,
      skillNamesLength: directNativeInventory?.skillNames?.length,
      unknownSkillNamesLength: directNativeInventory?.unrecognizedSkillNames?.length,
      unknownSkillDispositionsLength: directNativeInventory?.unrecognizedSkillDispositions?.length,
      stateDigestLength: directNativeDecisionBinding?.decisionStateSha256?.length,
      stateDigestHex: /^[a-f0-9]{64}$/i.test(directNativeDecisionBinding?.decisionStateSha256 ?? ''),
      providerConfigDigestLength: directNativeDecisionBinding?.providerConfigSha256?.length,
      providerConfigDigestHex: /^[a-f0-9]{64}$/i.test(directNativeDecisionBinding?.providerConfigSha256 ?? ''),
      invocation: directNativeDecisionBinding?.invocation,
      providerId: directNativeDecisionBinding?.providerId
    }));

// A non-empty Native-issued set must be immutable just like the explicit empty
// proof. The private WeakMap issuer brand binds array identity; recursively
// frozen action contents bind the actual target/resource/legality values too.
const nonEmptyNativeCatalog = structuredClone(SkillRules.skillBook());
nonEmptyNativeCatalog.kits.Paladin = [rootSkill];
const nonEmptyNativeEvidence = 'synthetic Native immutable-candidate fixture only';
let nativeFixtureRosterIds = [];
let poisonedNativeObjectFreezeCalls = 0;
let poisonedNativeArraySliceCalls = 0;
let poisonedNativeArrayMapCalls = 0;
let poisonedNativeMapGetCalls = 0;
let poisonedNativeMapHasCalls = 0;
let poisonedNativeMapSetCalls = 0;
let poisonedNativeSetHasCalls = 0;
let poisonedNativeWeakSetAddCalls = 0;
let poisonedNativeWeakSetHasCalls = 0;
let poisonedNativeWeakSetDeleteCalls = 0;
let poisonedNativeNumberConstructorCalls = 0;
let poisonedNativeNumberIsIntegerCalls = 0;
let poisonedNativeNumberIsFiniteCalls = 0;
let poisonedNativeStringCalls = 0;
let poisonedNativeStringTrimCalls = 0;
let poisonedNativeRegExpTestCalls = 0;
let poisonedNativeRegExpExecCalls = 0;
let poisonedNativeRegExpReplaceCalls = 0;
const poisonedNativeStringMethodCalls = Object.create(null);
const nativeStringMethods = ['includes', 'endsWith', 'replace', 'localeCompare', 'slice', 'toLowerCase'];
const originalNativeStringMethodDescriptors = Object.create(null);
for (const method of nativeStringMethods) {
  poisonedNativeStringMethodCalls[method] = 0;
  originalNativeStringMethodDescriptors[method] = Object.getOwnPropertyDescriptor(String.prototype, method);
}
const poisonedNativeNumber = function PoisonedNativeNumber() {
  poisonedNativeNumberConstructorCalls += 1;
  throw new Error('Native target validation must use the captured Number constructor');
};
poisonedNativeNumber.isInteger = function () {
  poisonedNativeNumberIsIntegerCalls += 1;
  throw new Error('Native target validation must use captured Number.isInteger');
};
poisonedNativeNumber.isFinite = function () {
  poisonedNativeNumberIsFiniteCalls += 1;
  throw new Error('Native target/envelope validation must use captured Number.isFinite');
};
const poisonedNativeString = function PoisonedNativeString() {
  poisonedNativeStringCalls += 1;
  throw new Error('Native target validation must use the captured String constructor');
};
const poisonedNativeCollectionCalls = Object.create(null);
const nativeCollectionMethods = ['filter', 'some', 'every', 'find', 'includes', 'sort', 'join', 'push', 'splice', 'entries', 'flatMap'];
const originalNativeCollectionDescriptors = Object.create(null);
for (const method of nativeCollectionMethods) {
  poisonedNativeCollectionCalls[method] = 0;
  originalNativeCollectionDescriptors[method] = Object.getOwnPropertyDescriptor(Array.prototype, method);
}
const originalNativeObjectFreezeDescriptor = Object.getOwnPropertyDescriptor(Object, 'freeze');
const originalNativeArraySliceDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'slice');
const originalNativeArrayMapDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'map');
const originalNativeMapGetDescriptor = Object.getOwnPropertyDescriptor(Map.prototype, 'get');
const originalNativeMapHasDescriptor = Object.getOwnPropertyDescriptor(Map.prototype, 'has');
const originalNativeMapSetDescriptor = Object.getOwnPropertyDescriptor(Map.prototype, 'set');
const originalNativeSetHasDescriptor = Object.getOwnPropertyDescriptor(Set.prototype, 'has');
const originalNativeWeakSetAddDescriptor = Object.getOwnPropertyDescriptor(WeakSet.prototype, 'add');
const originalNativeWeakSetHasDescriptor = Object.getOwnPropertyDescriptor(WeakSet.prototype, 'has');
const originalNativeWeakSetDeleteDescriptor = Object.getOwnPropertyDescriptor(WeakSet.prototype, 'delete');
const originalNativeGlobalNumberDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Number');
const originalNativeGlobalStringDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'String');
const originalNativeStringTrimDescriptor = Object.getOwnPropertyDescriptor(String.prototype, 'trim');
const originalNativeRegExpTestDescriptor = Object.getOwnPropertyDescriptor(RegExp.prototype, 'test');
const originalNativeRegExpExecDescriptor = Object.getOwnPropertyDescriptor(RegExp.prototype, 'exec');
const originalNativeRegExpReplaceDescriptor = Object.getOwnPropertyDescriptor(RegExp.prototype, Symbol.replace);
const nonEmptyNativeProvider = NativeActionCatalog.createNativeLegalActionProvider({
  catalog: nonEmptyNativeCatalog,
  availabilityProvider() {
    const originalFreezeDescriptor = Object.getOwnPropertyDescriptor(Object, 'freeze');
    Object.defineProperty(Object, 'freeze', {
      ...originalFreezeDescriptor,
      value() {
        poisonedNativeObjectFreezeCalls += 1;
        throw new Error('Native issuance must use the captured Object.freeze intrinsic');
      }
    });
    Object.defineProperty(Array.prototype, 'slice', {
      ...originalNativeArraySliceDescriptor,
      value() {
        poisonedNativeArraySliceCalls += 1;
        throw new Error('Native issuance must use the captured Array.prototype.slice intrinsic');
      }
    });
    Object.defineProperty(Array.prototype, 'map', {
      ...originalNativeArrayMapDescriptor,
      value() {
        poisonedNativeArrayMapCalls += 1;
        throw new Error('Native issuer metadata must use the captured Array.prototype.map intrinsic');
      }
    });
    return {
      status: 'available',
      evidence: nonEmptyNativeEvidence,
      gates: {
        cooldown: { status: 'satisfied', evidence: nonEmptyNativeEvidence },
        charges: { status: 'satisfied', evidence: nonEmptyNativeEvidence },
        ultimateReadiness: { status: 'not_applicable', evidence: nonEmptyNativeEvidence },
        resourceReadiness: { status: 'satisfied', evidence: nonEmptyNativeEvidence },
        statusRestrictions: { status: 'satisfied', evidence: nonEmptyNativeEvidence },
        modeRestrictions: { status: 'satisfied', evidence: nonEmptyNativeEvidence },
        skillSpecificRestrictions: { status: 'satisfied', evidence: nonEmptyNativeEvidence }
      }
    };
  },
  targetProvider({ roster }) {
    const targetId = 'enemy-paladin-1';
    const coverage = (() => {
      const evaluatedUnitIds = [];
      const excludedUnits = [];
      for (let index = 0; index < roster.length; index += 1) {
        const unit = roster[index];
        nativeFixtureRosterIds[index] = unit.id;
        evaluatedUnitIds[evaluatedUnitIds.length] = unit.id;
        if (String(unit.id) !== targetId) {
          excludedUnits[excludedUnits.length] = {
            unitId: unit.id,
            reason: 'not the selected synthetic opponent target',
            evidence: nonEmptyNativeEvidence
          };
        }
      }
      return { evaluatedUnitIds, eligibleUnitIds: [targetId], excludedUnits };
    })();
    // The first untrusted provider has returned. Poison every common Array
    // collection method before Native validates/normalizes its output and
    // before the action-envelope callback executes.
    for (const method of nativeCollectionMethods) {
      const original = originalNativeCollectionDescriptors[method];
      Object.defineProperty(Array.prototype, method, {
        ...original,
        value() {
          poisonedNativeCollectionCalls[method] += 1;
          throw new Error('Native validation must use captured Array.prototype.' + method);
        }
      });
    }
    Object.defineProperty(Map.prototype, 'get', {
      ...originalNativeMapGetDescriptor,
      value() {
        poisonedNativeMapGetCalls += 1;
        throw new Error('Native post-target validation must use captured Map.prototype.get');
      }
    });
    Object.defineProperty(Map.prototype, 'has', {
      ...originalNativeMapHasDescriptor,
      value() {
        poisonedNativeMapHasCalls += 1;
        throw new Error('Native post-target validation must use captured Map.prototype.has');
      }
    });
    Object.defineProperty(Map.prototype, 'set', {
      ...originalNativeMapSetDescriptor,
      value() {
        poisonedNativeMapSetCalls += 1;
        throw new Error('Native post-target disposition updates must use captured Map.prototype.set');
      }
    });
    Object.defineProperty(Set.prototype, 'has', {
      ...originalNativeSetHasDescriptor,
      value() {
        poisonedNativeSetHasCalls += 1;
        throw new Error('Native post-target validation must use captured Set.prototype.has');
      }
    });
    Object.defineProperty(WeakSet.prototype, 'add', {
      ...originalNativeWeakSetAddDescriptor,
      value() {
        poisonedNativeWeakSetAddCalls += 1;
        throw new Error('Native descriptor snapshots must use captured WeakSet.prototype.add');
      }
    });
    Object.defineProperty(WeakSet.prototype, 'has', {
      ...originalNativeWeakSetHasDescriptor,
      value() {
        poisonedNativeWeakSetHasCalls += 1;
        throw new Error('Native descriptor snapshots must use captured WeakSet.prototype.has');
      }
    });
    Object.defineProperty(WeakSet.prototype, 'delete', {
      ...originalNativeWeakSetDeleteDescriptor,
      value() {
        poisonedNativeWeakSetDeleteCalls += 1;
        throw new Error('Native descriptor snapshots must use captured WeakSet.prototype.delete');
      }
    });
    Object.defineProperty(globalThis, 'Number', {
      ...originalNativeGlobalNumberDescriptor,
      value: poisonedNativeNumber
    });
    Object.defineProperty(globalThis, 'String', {
      ...originalNativeGlobalStringDescriptor,
      value: poisonedNativeString
    });
    Object.defineProperty(String.prototype, 'trim', {
      ...originalNativeStringTrimDescriptor,
      value() {
        poisonedNativeStringTrimCalls += 1;
        throw new Error('Native post-target validation must use captured String.prototype.trim');
      }
    });
    for (const method of nativeStringMethods) {
      const original = originalNativeStringMethodDescriptors[method];
      Object.defineProperty(String.prototype, method, {
        ...original,
        value() {
          poisonedNativeStringMethodCalls[method] += 1;
          throw new Error('Native post-target validation must use captured String.prototype.' + method);
        }
      });
    }
    Object.defineProperty(RegExp.prototype, 'test', {
      ...originalNativeRegExpTestDescriptor,
      value() {
        poisonedNativeRegExpTestCalls += 1;
        throw new Error('Native post-target validation must not dispatch RegExp.prototype.test');
      }
    });
    Object.defineProperty(RegExp.prototype, 'exec', {
      ...originalNativeRegExpExecDescriptor,
      value() {
        poisonedNativeRegExpExecCalls += 1;
        throw new Error('Native post-target validation must not dispatch RegExp.prototype.exec');
      }
    });
    Object.defineProperty(RegExp.prototype, Symbol.replace, {
      ...originalNativeRegExpReplaceDescriptor,
      value() {
        poisonedNativeRegExpReplaceCalls += 1;
        throw new Error('Native post-target validation must not dispatch RegExp.prototype[Symbol.replace]');
      }
    });
    return { complete: true, evidence: nonEmptyNativeEvidence,
      targets: [{ targetId, targetCount: 1 }], coverage };
  },
  actionEnvelopeProvider({ actor, skill }) {
    return {
      turnBonus: 0,
      resourceTransition: null,
      tokenTransition: {
        cost: skill.cost,
        gain: 0,
        max: actor.tokensMax,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      },
      procConfig: [],
      procCatalogComplete: true,
      evidence: {
        turnBonus: nonEmptyNativeEvidence,
        resourceTransition: nonEmptyNativeEvidence,
        tokenTransition: nonEmptyNativeEvidence
      }
    };
  }
});
let nonEmptyNativeIssued;
try {
  nonEmptyNativeIssued = nonEmptyNativeProvider(baseScenario.initialState, actorId);
} finally {
  Object.defineProperty(Object, 'freeze', originalNativeObjectFreezeDescriptor);
  Object.defineProperty(Array.prototype, 'slice', originalNativeArraySliceDescriptor);
  Object.defineProperty(Array.prototype, 'map', originalNativeArrayMapDescriptor);
  Object.defineProperty(Map.prototype, 'get', originalNativeMapGetDescriptor);
  Object.defineProperty(Map.prototype, 'has', originalNativeMapHasDescriptor);
  Object.defineProperty(Map.prototype, 'set', originalNativeMapSetDescriptor);
  Object.defineProperty(Set.prototype, 'has', originalNativeSetHasDescriptor);
  Object.defineProperty(WeakSet.prototype, 'add', originalNativeWeakSetAddDescriptor);
  Object.defineProperty(WeakSet.prototype, 'has', originalNativeWeakSetHasDescriptor);
  Object.defineProperty(WeakSet.prototype, 'delete', originalNativeWeakSetDeleteDescriptor);
  Object.defineProperty(globalThis, 'Number', originalNativeGlobalNumberDescriptor);
  Object.defineProperty(globalThis, 'String', originalNativeGlobalStringDescriptor);
  Object.defineProperty(String.prototype, 'trim', originalNativeStringTrimDescriptor);
  for (const method of nativeStringMethods) {
    Object.defineProperty(String.prototype, method, originalNativeStringMethodDescriptors[method]);
  }
  Object.defineProperty(RegExp.prototype, 'test', originalNativeRegExpTestDescriptor);
  Object.defineProperty(RegExp.prototype, 'exec', originalNativeRegExpExecDescriptor);
  Object.defineProperty(RegExp.prototype, Symbol.replace, originalNativeRegExpReplaceDescriptor);
  for (const method of nativeCollectionMethods) {
    Object.defineProperty(Array.prototype, method, originalNativeCollectionDescriptors[method]);
  }
}
assert.equal(poisonedNativeObjectFreezeCalls, 0,
  'Native metadata and issued action freezing must not dispatch through mutable Object.freeze');
assert.equal(poisonedNativeArraySliceCalls, 0,
  'Native post-callback array copies must use the module-captured Array.prototype.slice');
assert.equal(poisonedNativeArrayMapCalls, 0,
  'Native issuer metadata must use the module-captured Array.prototype.map');
for (const method of nativeCollectionMethods) {
  assert.equal(poisonedNativeCollectionCalls[method], 0,
    'Native post-callback validation must use captured Array.prototype.' + method);
}
assert.equal(poisonedNativeMapGetCalls, 0,
  'Native post-target validation and projection must use the captured Map.prototype.get intrinsic');
assert.equal(poisonedNativeMapHasCalls, 0,
  'Native target membership validation must use the captured Map.prototype.has intrinsic');
assert.equal(poisonedNativeMapSetCalls, 0,
  'Native post-target disposition updates must use the captured Map.prototype.set intrinsic');
assert.equal(poisonedNativeSetHasCalls, 0,
  'Native target coverage validation must use the captured Set.prototype.has intrinsic');
assert.equal(poisonedNativeWeakSetAddCalls, 0,
  'Native descriptor snapshots must use the captured WeakSet.prototype.add intrinsic');
assert.equal(poisonedNativeWeakSetHasCalls, 0,
  'Native descriptor snapshots must use the captured WeakSet.prototype.has intrinsic');
assert.equal(poisonedNativeWeakSetDeleteCalls, 0,
  'Native descriptor snapshots must use the captured WeakSet.prototype.delete intrinsic');
assert.equal(poisonedNativeNumberConstructorCalls, 0,
  'Native target HP coercion must use the captured Number constructor');
assert.equal(poisonedNativeNumberIsIntegerCalls, 0,
  'Native targetCount validation must use captured Number.isInteger');
assert.equal(poisonedNativeNumberIsFiniteCalls, 0,
  'Native action-envelope numeric validation must use captured Number.isFinite');
assert.equal(poisonedNativeStringCalls, 0,
  'Native target identity and side validation must use the captured String constructor');
assert.equal(poisonedNativeStringTrimCalls, 0,
  'Native target/coverage/envelope validation must use captured String.prototype.trim');
for (const method of nativeStringMethods) {
  assert.equal(poisonedNativeStringMethodCalls[method], 0,
    'Native post-target validation must use captured String.prototype.' + method);
}
assert.equal(poisonedNativeRegExpTestCalls, 0,
  'Native post-target validation must avoid RegExp.prototype.test dispatch');
assert.equal(poisonedNativeRegExpExecCalls, 0,
  'Native post-target validation must avoid RegExp.prototype.exec dispatch inside captured matchers');
assert.equal(poisonedNativeRegExpReplaceCalls, 0,
  'Native post-target path normalization must not dispatch RegExp.prototype[Symbol.replace]');
assert.equal(nonEmptyNativeIssued.length, 1,
  'the Native immutability fixture must issue one real candidate');
const originalNativeAction = nonEmptyNativeIssued[0];
const originalNativeActionSnapshot = structuredClone(originalNativeAction);
const issuedTargetCoverage = originalNativeAction.legalityEvidence.targetCoverage;
assert.deepEqual(issuedTargetCoverage.evaluatedUnitIds, nativeFixtureRosterIds,
  'poisoned collection methods cannot skip or reorder any evaluated roster member');
assert.deepEqual(issuedTargetCoverage.eligibleUnitIds, ['enemy-paladin-1'],
  'the explicit target eligibility remains unchanged after poisoned collection methods');
assert.equal(issuedTargetCoverage.excludedUnits.length, nativeFixtureRosterIds.length - 1,
  'every non-selected roster member remains represented by an explicit exclusion');
assert.ok(issuedTargetCoverage.excludedUnits.every(row =>
  row.reason === 'not the selected synthetic opponent target' && row.evidence === nonEmptyNativeEvidence),
  'exclusion reasons and evidence remain intact after poisoned collection methods');
const nativeIssuedMetadata = Object.getOwnPropertyDescriptor(
  nonEmptyNativeIssued, '_nativeDecisionMetadata'
)?.value;
assert.equal(Object.isFrozen(nonEmptyNativeIssued), true,
  'the complete Native candidate array must be immutable after issuance');
assert.equal(Object.isFrozen(originalNativeAction), true,
  'each Native action row must be immutable after issuance');
assert.equal(Object.isFrozen(originalNativeAction.skill), true,
  'nested skill descriptors must be immutable after issuance');
assert.equal(Object.isFrozen(originalNativeAction.tokenTransition), true,
  'nested resource/token transition values must be immutable after issuance');
assert.equal(Object.isFrozen(originalNativeAction.legalityEvidence), true,
  'nested legality evidence must be immutable after issuance');
assert.throws(() => { nonEmptyNativeIssued[0] = {}; }, TypeError,
  'a caller cannot replace a candidate while retaining the branded array identity');
assert.throws(() => { originalNativeAction.targetId = 'enemy-paladin-2'; }, TypeError,
  'a caller cannot retarget an issued action');
assert.throws(() => { originalNativeAction.targetIds.push('enemy-paladin-2'); }, TypeError,
  'a caller cannot extend the nested target set of an issued action');
assert.throws(() => {
  originalNativeAction.legalityEvidence.targetCoverage.eligibleUnitIds.push('enemy-paladin-2');
}, TypeError, 'a caller cannot mutate nested target-coverage evidence');
assert.throws(() => { originalNativeAction.tokenTransition.cost = 0; }, TypeError,
  'a caller cannot change the issued token/resource transition');
assert.throws(() => { originalNativeAction.legalityEvidence.targets = 'forged'; }, TypeError,
  'a caller cannot mutate nested legality evidence');
assert.strictEqual(nonEmptyNativeIssued[0], originalNativeAction,
  'the same issued action identity remains after rejected mutations');
assert.deepEqual(nonEmptyNativeIssued[0], originalNativeActionSnapshot,
  'all decision-bearing action values remain unchanged after rejected mutations');
assert.equal(NativeActionCatalog.verifyNativeDecisionMetadataForIssuedActionSet(
  nonEmptyNativeIssued, nativeIssuedMetadata
), true, 'the genuine non-empty issuer proof remains valid after rejected mutations');

// Availability callbacks run before Native builds its issuer-branded disposition
// report. Poison the page's collection methods at that exact callback boundary.
// Validation must still classify an explicit blocked gate and issue a complete,
// immutable report from the captured helpers.
{
  const catalog = structuredClone(SkillRules.skillBook());
  catalog.kits.Paladin = [rootSkill];
  const evidence = 'synthetic Native availability poison fixture';
  const methodNames = ['map', 'filter', 'includes', 'sort', 'join'];
  const originalMethods = [];
  const poisonCalls = { map: 0, filter: 0, includes: 0, sort: 0, join: 0, entries: 0, mapGet: 0 };
  for (let index = 0; index < methodNames.length; index += 1) {
    const name = methodNames[index];
    originalMethods[index] = Object.getOwnPropertyDescriptor(Array.prototype, name);
  }
  const originalEntries = Object.getOwnPropertyDescriptor(Object, 'entries');
  const originalMapGet = Object.getOwnPropertyDescriptor(Map.prototype, 'get');
  const poison = () => {
    for (let index = 0; index < methodNames.length; index += 1) {
      const name = methodNames[index];
      Object.defineProperty(Array.prototype, name, {
        ...originalMethods[index],
        value() {
          poisonCalls[name] += 1;
          throw new Error('mutable Array.prototype.' + name + ' must not run after availability callbacks');
        }
      });
    }
    Object.defineProperty(Object, 'entries', {
      ...originalEntries,
      value() {
        poisonCalls.entries += 1;
        throw new Error('mutable Object.entries must not run after availability callbacks');
      }
    });
    Object.defineProperty(Map.prototype, 'get', {
      ...originalMapGet,
      value() {
        poisonCalls.mapGet += 1;
        throw new Error('mutable Map.prototype.get must not run after availability callbacks');
      }
    });
  };
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog,
    availabilityProvider() {
      poison();
      return {
        status: 'unavailable',
        evidence,
        gates: {
          cooldown: { status: 'satisfied', evidence },
          charges: { status: 'satisfied', evidence },
          ultimateReadiness: { status: 'not_applicable', evidence },
          resourceReadiness: { status: 'satisfied', evidence },
          statusRestrictions: { status: 'satisfied', evidence },
          modeRestrictions: {
            status: 'blocked', evidence, reason: 'synthetic mode block'
          },
          skillSpecificRestrictions: { status: 'satisfied', evidence }
        }
      };
    },
    targetProvider() { throw new Error('blocked skill must not enumerate targets'); },
    actionEnvelopeProvider() { throw new Error('blocked skill must not request an action envelope'); }
  });
  let actions;
  let failure = null;
  try {
    actions = provider(baseScenario.initialState, actorId);
  } catch (error) {
    failure = error;
  } finally {
    for (let index = 0; index < methodNames.length; index += 1) {
      Object.defineProperty(Array.prototype, methodNames[index], originalMethods[index]);
    }
    Object.defineProperty(Object, 'entries', originalEntries);
    Object.defineProperty(Map.prototype, 'get', originalMapGet);
  }
  assert.equal(failure, null, 'Native validation/reporting must complete after hostile availability callbacks');
  for (let index = 0; index < methodNames.length; index += 1) {
    assert.equal(poisonCalls[methodNames[index]], 0,
      'post-callback validation must use captured Array.prototype.' + methodNames[index]);
  }
  assert.equal(poisonCalls.entries, 0,
    'post-callback blocked-gate projection must use captured Object.entries');
  assert.equal(poisonCalls.mapGet, 0,
    'post-callback resource-readiness validation must use captured Map.prototype.get');
  assert.equal(actions.length, 0, 'the source-blocked candidate remains excluded');
  const metadata = Object.getOwnPropertyDescriptor(actions, '_nativeDecisionMetadata')?.value;
  assert.ok(metadata && NativeActionCatalog.verifyNativeDecisionMetadataForIssuedActionSet(actions, metadata),
    'the exact empty candidate array retains a valid Native issuer proof');
  assert.equal(metadata.skillDispositionReport.length, 1,
    'the Native sidecar retains one disposition for every class-kit skill');
  const disposition = metadata.skillDispositionReport[0];
  assert.equal(disposition.skillName, rootSkill);
  assert.equal(disposition.status, 'excluded');
  assert.equal(disposition.reasonCode, 'availability_gate_blocked');
  assert.equal(disposition.evidence.blockedGates.length, 1);
  assert.equal(disposition.evidence.blockedGates[0].gateName, 'modeRestrictions');
  assert.equal(disposition.evidence.blockedGates[0].reason, 'synthetic mode block');
}

// Native own-data array validation accepts only canonical decimal indexes.
// Keep the own-key count equal to length + 1 and leave the last dense slot
// represented by a noncanonical key so this exercises index parsing itself.
for (const malformedKey of ['00', '1e0', '-1']) {
  const evidence = 'synthetic Native noncanonical array-index fixture';
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog: nonEmptyNativeCatalog,
    availabilityProvider() {
      return {
        status: 'available',
        evidence,
        gates: {
          cooldown: { status: 'satisfied', evidence },
          charges: { status: 'satisfied', evidence },
          ultimateReadiness: { status: 'not_applicable', evidence },
          resourceReadiness: { status: 'satisfied', evidence },
          statusRestrictions: { status: 'satisfied', evidence },
          modeRestrictions: { status: 'satisfied', evidence },
          skillSpecificRestrictions: { status: 'satisfied', evidence }
        }
      };
    },
    targetProvider({ roster }) {
      const targetId = 'enemy-paladin-1';
      const evaluatedUnitIds = new Array(roster.length);
      const excludedUnits = [];
      for (let index = 0; index < roster.length; index += 1) {
        const unit = roster[index];
        if (index < roster.length - 1) {
          evaluatedUnitIds[index] = String(unit.id);
        } else {
          Object.defineProperty(evaluatedUnitIds, malformedKey, {
            value: String(unit.id), enumerable: true, configurable: true, writable: true
          });
        }
        if (String(unit.id) !== targetId) {
          excludedUnits[excludedUnits.length] = {
            unitId: String(unit.id),
            reason: 'not the selected synthetic opponent target',
            evidence
          };
        }
      }
      return {
        complete: true,
        evidence,
        targets: [{ targetId, targetCount: 1 }],
        coverage: {
          evaluatedUnitIds,
          eligibleUnitIds: [targetId],
          excludedUnits
        }
      };
    },
    actionEnvelopeProvider() {
      throw new Error('invalid coverage index must fail before envelope construction');
    }
  });

  let failure = null;
  try {
    provider(baseScenario.initialState, actorId);
  } catch (error) {
    failure = error;
  }
  assert.equal(failure?.code, 'STRATEGY_TARGET_COVERAGE_ID_INVALID',
    'noncanonical evaluatedUnitIds key ' + malformedKey + ' must fail closed');
}

// Poisoned filter/sort helpers must not suppress malformed provider fields.
for (const malformed of [
  {
    expectedCode: 'STRATEGY_SKILL_AVAILABILITY_FIELDS_INVALID',
    mutate(result) { result.unexpectedNativeField = true; }
  },
  {
    expectedCode: 'STRATEGY_SKILL_AVAILABILITY_GATE_FIELDS_INVALID',
    mutate(result) { result.gates.modeRestrictions.unexpectedGateField = true; }
  }
]) {
  const catalog = structuredClone(SkillRules.skillBook());
  catalog.kits.Paladin = [rootSkill];
  const evidence = 'synthetic Native malformed availability fixture';
  const originalFilter = Object.getOwnPropertyDescriptor(Array.prototype, 'filter');
  const originalSort = Object.getOwnPropertyDescriptor(Array.prototype, 'sort');
  let poisonedFilterCalls = 0;
  let poisonedSortCalls = 0;
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog,
    availabilityProvider() {
      Object.defineProperty(Array.prototype, 'filter', {
        ...originalFilter,
        value() {
          poisonedFilterCalls += 1;
          throw new Error('mutable Array.prototype.filter must not suppress malformed Native fields');
        }
      });
      Object.defineProperty(Array.prototype, 'sort', {
        ...originalSort,
        value() {
          poisonedSortCalls += 1;
          throw new Error('mutable Array.prototype.sort must not suppress malformed Native fields');
        }
      });
      const result = {
        status: 'available',
        evidence,
        gates: {
          cooldown: { status: 'satisfied', evidence },
          charges: { status: 'satisfied', evidence },
          ultimateReadiness: { status: 'not_applicable', evidence },
          resourceReadiness: { status: 'satisfied', evidence },
          statusRestrictions: { status: 'satisfied', evidence },
          modeRestrictions: { status: 'satisfied', evidence },
          skillSpecificRestrictions: { status: 'satisfied', evidence }
        }
      };
      malformed.mutate(result);
      return result;
    },
    targetProvider() { throw new Error('invalid availability must fail before target enumeration'); },
    actionEnvelopeProvider() { throw new Error('invalid availability must fail before envelope construction'); }
  });
  let failure = null;
  try {
    provider(baseScenario.initialState, actorId);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Array.prototype, 'filter', originalFilter);
    Object.defineProperty(Array.prototype, 'sort', originalSort);
  }
  assert.ok(failure, 'malformed Native provider output must remain rejected');
  assert.equal(failure.code, malformed.expectedCode);
  assert.equal(poisonedFilterCalls, 0,
    'strict Native field validation must use captured Array.prototype.filter');
  assert.equal(poisonedSortCalls, 0,
    'strict Native error reporting must use captured Array.prototype.sort');
}

// Availability callbacks can poison Array#filter after Native has loaded.
// A valid unavailable result must retain its exact blocked-gate disposition.
{
  const evidence = 'synthetic availability filter hardening fixture';
  const gates = {
    cooldown: { status: 'blocked', evidence, reason: 'cooldown observed active' },
    charges: { status: 'satisfied', evidence },
    ultimateReadiness: { status: 'not_applicable', evidence },
    resourceReadiness: { status: 'satisfied', evidence },
    statusRestrictions: { status: 'satisfied', evidence },
    modeRestrictions: { status: 'satisfied', evidence },
    skillSpecificRestrictions: { status: 'satisfied', evidence }
  };
  const originalFilter = Object.getOwnPropertyDescriptor(Array.prototype, 'filter');
  let poisonedFilterCalls = 0;
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog: nonEmptyNativeCatalog,
    availabilityProvider() {
      Object.defineProperty(Array.prototype, 'filter', {
        ...originalFilter,
        value() {
          poisonedFilterCalls += 1;
          throw new Error('Native availability validation must use captured Array.prototype.filter');
        }
      });
      return { status: 'unavailable', evidence, gates };
    },
    targetProvider() {
      throw new Error('a blocked Native skill must not enumerate targets');
    },
    actionEnvelopeProvider() {
      throw new Error('a blocked Native skill must not request an action envelope');
    }
  });
  let issued;
  try {
    issued = provider(baseScenario.initialState, actorId);
  } finally {
    Object.defineProperty(Array.prototype, 'filter', originalFilter);
  }
  assert.equal(poisonedFilterCalls, 0,
    'Native availability validation and blocked disposition must not dispatch through mutable Array.prototype.filter');
  assert.equal(issued.length, 0, 'a blocked availability gate yields no legal action');
  const metadata = Object.getOwnPropertyDescriptor(issued, '_nativeDecisionMetadata')?.value;
  let disposition = null;
  for (let index = 0; index < metadata.skillDispositionReport.length; index += 1) {
    if (metadata.skillDispositionReport[index].skillName === rootSkill) {
      disposition = metadata.skillDispositionReport[index];
      break;
    }
  }
  assert.equal(disposition?.reasonCode, 'availability_gate_blocked');
  assert.equal(disposition?.evidence?.blockedGates?.length, 1);
  assert.equal(disposition?.evidence?.blockedGates?.[0]?.gateName, 'cooldown');
}

// A poisoned filter cannot suppress strict rejection of an unknown provider
// field. The validator must still return its own typed schema error.
{
  const evidence = 'synthetic malformed availability fixture';
  const gates = {
    cooldown: { status: 'satisfied', evidence },
    charges: { status: 'satisfied', evidence },
    ultimateReadiness: { status: 'not_applicable', evidence },
    resourceReadiness: { status: 'satisfied', evidence },
    statusRestrictions: { status: 'satisfied', evidence },
    modeRestrictions: { status: 'satisfied', evidence },
    skillSpecificRestrictions: { status: 'satisfied', evidence }
  };
  const originalFilter = Object.getOwnPropertyDescriptor(Array.prototype, 'filter');
  let poisonedFilterCalls = 0;
  const provider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog: nonEmptyNativeCatalog,
    availabilityProvider() {
      Object.defineProperty(Array.prototype, 'filter', {
        ...originalFilter,
        value() {
          poisonedFilterCalls += 1;
          throw new Error('Native schema validation must use captured Array.prototype.filter');
        }
      });
      return { status: 'available', evidence, gates, unauthorizedField: true };
    },
    targetProvider() {
      throw new Error('malformed Native availability must fail before target enumeration');
    },
    actionEnvelopeProvider() {
      throw new Error('malformed Native availability must fail before action-envelope construction');
    }
  });
  let failure;
  try {
    provider(baseScenario.initialState, actorId);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Array.prototype, 'filter', originalFilter);
  }
  assert.equal(poisonedFilterCalls, 0,
    'strict availability schema validation must not dispatch through mutable Array.prototype.filter');
  assert.equal(failure?.code, 'STRATEGY_SKILL_AVAILABILITY_FIELDS_INVALID',
    'an extra top-level provider field remains rejected under a poisoned filter');
}

const standardProvider = createLegalActionsProvider();
for (const policy of ['discard_residual', 'retain_as_generic_shield']) {
  const world = structuredClone(baseScenario);
  world.manaShieldResidualExpiryPolicy = policy;
  const root = Runner.prepareCounterfactualRootDecision({
    scenario: world,
    legalActionsProvider: standardProvider,
    perspectiveSide: 'ally',
    continuationPolicy: 'material_baseline',
    maxCandidates: 16
  });
  assert.equal(root.manaShieldResidualExpiryPolicy, policy,
    'the maintained R824 root consumer retains the selected per-world lifecycle assumption');
  assert.ok(root.legalActions.length > 0);
}
const baselineLegalActions = Runner.prepareCounterfactualRootDecision({
  scenario: baseScenario,
  legalActionsProvider: standardProvider,
  perspectiveSide: 'ally',
  continuationPolicy: 'material_baseline',
  maxCandidates: 16
}).legalActions;
assert.ok(Array.isArray(baselineLegalActions) && baselineLegalActions.length > 0,
  'the baseline provider must return at least one legal action before Native proof comparison');

const directNativeProofRow =
  directNativeEmptyProvided.actions._nativeDecisionMetadata.skillDispositionReport[0];
assert.equal(directNativeProofRow?.reasonCode, 'availability_gate_blocked',
  'the issuer proof report must retain its Native-specific exclusion reason');

const lowTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-mechanics-join-low-target',
  version: 'r376-st-low-target-v1',
  seed: 82411,
  defaultProfile: { rotationSlots: [responseSkill], targetType: 'st_low' }
});
const highTargetPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-mechanics-join-high-target',
  version: 'r376-st-high-target-v1',
  seed: 82412,
  defaultProfile: { rotationSlots: [responseSkill], targetType: 'st_high' }
});

// Bridge the paired runner's action-returning selector seam to the same
// maintained actor-observable R376 descriptor used by the R824 grid. Preserve
// state snapshots so each candidate branch starts from an identical policy.
function createLowTargetOpponentSelector() {
  const policy = lowTargetPolicy.createPolicy();
  const selector = (actions, context) => {
    const handle = policy.selectAction(context?.actorObservableInput);
    const match = typeof handle === 'string'
      ? /^candidate:(\d+)$/.exec(handle) : null;
    if (!match) throw new TypeError('R376 selector must return a structural candidate handle');
    const index = Number(match[1]);
    if (!Number.isSafeInteger(index) || index < 0 || index >= actions.length) {
      throw new RangeError('R376 selector returned an out-of-set candidate handle');
    }
    return actions[index];
  };
  selector.snapshotState = () => policy.snapshotState();
  selector.restoreState = state => policy.restoreState(state);
  return selector;
}

 
// The action-comparison runner's actorObservablePolicy seam is different from
// the opponent selector seam: it passes the sanitized actor observation
// directly and expects a structural candidate handle. Keep this adapter
// separate so the test exercises the maintained interface.
function createLowTargetActorObservablePolicy() {
  const policy = lowTargetPolicy.createPolicy();
  const selector = input => policy.selectAction(input);
  selector.snapshotState = () => policy.snapshotState();
  selector.restoreState = state => policy.restoreState(state);
  return selector;
}

// Continuation configuration identity must describe the algorithm and ordered
// per-scenario assumptions, not the arbitrary IDs assigned to training roots.
// The per-scenario provenance and branch IDs must still retain those IDs.
{
  const baseRosterSideCounts = baseScenario.initialState.reduce((counts, unit) => {
    counts[unit.side] = (counts[unit.side] || 0) + 1;
    return counts;
  }, {});
  assert.equal(baseScenario.initialState.length, 10,
    'the identity comparison must preserve the source-complete 5v5 roster required by Native');
  assert.equal(baseRosterSideCounts.ally, 5);
  assert.equal(baseRosterSideCounts.enemy, 5);
  const buildIdentityScenarios = (prefix, policies) => policies.map((policy, index) => {
    const scenario = structuredClone(baseScenario);
    scenario.scenarioId = prefix + '-root-' + index;
    scenario.sourceMatchId = prefix + '-match-' + index;
    scenario.randomSeed = 82470 + index;
    // Keep the maintained full roster and exact initiative order. A 1v1
    // truncation makes source-scoped Native candidate inputs unknown and
    // leaves the actor-observable R376 selector with no legal candidate set.
    scenario.initiativeOrder = baseScenario.initiativeOrder.slice();
    scenario.manaShieldResidualExpiryPolicy = policy;
    return scenario;
  });
  const runIdentityComparison = scenarios => Runner.runCounterfactualActionComparison({
    scenarios,
    legalActionsProvider: standardProvider,
    opponentPolicy: createLowTargetOpponentSelector(),
    opponentPolicyId: lowTargetPolicy.id,
    opponentPolicyVersion: lowTargetPolicy.version,
    opponentPolicyConfigHash: DIGEST('f'),
    legalActionProviderId: 'r824-continuation-identity-legal-actions',
    legalActionProviderConfigHash: DIGEST('e'),
    continuationPolicy: 'actor_observable_policy',
    informationMode: 'full_information_diagnostic',
    actorObservablePolicy: createLowTargetActorObservablePolicy(),
    actorObservablePolicyId: lowTargetPolicy.id,
    actorObservablePolicyVersion: lowTargetPolicy.version,
    actorObservablePolicyConfigHash: DIGEST('d'),
    perspectiveSide: 'ally',
    searchPlies: 2,
    nodeBudget: 16,
    maxPlies: 32,
    maxCandidates: 8,
    maxTotalBranches: 10,
    weights: {}
  });
  const firstIdentityScenarios = buildIdentityScenarios(
    'r824-continuation-config-root-a', [null, 'discard_residual']);
  const renamedIdentityScenarios = buildIdentityScenarios(
    'r824-continuation-config-root-b', [null, 'discard_residual']);
  const firstIdentityComparison = runIdentityComparison(firstIdentityScenarios);
  const renamedIdentityComparison = runIdentityComparison(renamedIdentityScenarios);
  assert.equal(
    firstIdentityComparison.metadata.continuationPolicy.configSha256,
    renamedIdentityComparison.metadata.continuationPolicy.configSha256,
    'equivalent ordered continuation assumptions share a config hash across different training-root IDs'
  );
  assert.deepEqual(
    firstIdentityComparison.metadata.scenarioProvenance.map(row => [
      row.scenarioId, row.sourceMatchId, row.manaShieldResidualExpiryPolicy
    ]),
    firstIdentityScenarios.map(scenario => [
      scenario.scenarioId, scenario.sourceMatchId, scenario.manaShieldResidualExpiryPolicy
    ]),
    'removing scenario IDs from the algorithm hash must not remove their exact per-scenario provenance'
  );
  assert.deepEqual(
    renamedIdentityComparison.metadata.scenarioProvenance.map(row => [
      row.scenarioId, row.sourceMatchId, row.manaShieldResidualExpiryPolicy
    ]),
    renamedIdentityScenarios.map(scenario => [
      scenario.scenarioId, scenario.sourceMatchId, scenario.manaShieldResidualExpiryPolicy
    ]),
    'renamed roots remain individually attributable after continuation config hashing'
  );
  assert.ok(firstIdentityComparison.rows.every(row =>
    firstIdentityScenarios.some(scenario =>
      scenario.scenarioId === row.scenarioId
      && row.branchId.startsWith(scenario.scenarioId + ':forced-root:'))),
  'each result row retains its own root ID in the branch identity');
  const changedPolicyComparison = runIdentityComparison(buildIdentityScenarios(
    'r824-continuation-config-root-c', [null, 'retain_as_generic_shield']));
  assert.notEqual(
    firstIdentityComparison.metadata.continuationPolicy.configSha256,
    changedPolicyComparison.metadata.continuationPolicy.configSha256,
    'changing an ordered per-scenario lifecycle assumption still changes continuation config identity'
  );
}

// Retain the paired source scenarios for the following independent config-hash test.
let manaResidualPairedScenariosForConfigTest = null;

// Paired counterfactual output must attribute a scenario's lifecycle
// hypothesis without requiring the original input list. Both alternatives
// execute on otherwise identical synthetic worlds with a positive, final-turn
// Mana Shield residual so the policy also changes the actual terminal state.
{
  const pairedScenarios = [];
  for (const [index, policy] of [
    [0, 'discard_residual'],
    [1, 'retain_as_generic_shield']
  ]) {
    const scenario = structuredClone(baseScenario);
    scenario.scenarioId = 'r824-mana-residual-paired-' + index;
    scenario.sourceMatchId = 'r824-mana-residual-paired-match-' + index;
    scenario.manaShieldResidualExpiryPolicy = policy;
    for (const unit of scenario.initialState) {
      if (unit.side === 'enemy') {
        unit.hp = 1000;
        unit.maxHP = 1000;
        unit.defenseCore = 1;
      }
    }
    const owner = scenario.initialState.find(unit => String(unit.id) === actorId);
    const grant = api.effects.activateManaShield(owner, 120, 0.25, 1);
    assert.equal(grant.status, 'activated');
    owner.manaShieldLayer.turnsRemaining = 1;
    owner.manaShieldTurns = 1;
    pairedScenarios.push(scenario);
  }

  const paired = Runner.runPairedCounterfactualSimulations({
    scenarios: pairedScenarios,
    legalActionsProvider: standardProvider,
    opponentPolicy: createLowTargetOpponentSelector(),
    opponentPolicyId: lowTargetPolicy.id,
    opponentPolicyVersion: lowTargetPolicy.version,
    opponentPolicyConfigHash: DIGEST('f'),
    legalActionProviderId: 'r824-mana-residual-paired-legal-actions',
    legalActionProviderConfigHash: DIGEST('e'),
    perspectiveSide: 'ally',
    searchPlies: 2,
    nodeBudget: 16,
    maxPlies: 24,
    weights: {}
  });

  manaResidualPairedScenariosForConfigTest = pairedScenarios;
  const expectedPolicyByScenario = new Map(pairedScenarios.map(scenario => [
    scenario.scenarioId, scenario.manaShieldResidualExpiryPolicy
  ]));
  assert.deepEqual(
    paired.metadata.scenarioProvenance.map(row => [
      row.scenarioId, row.manaShieldResidualExpiryPolicy
    ]),
    pairedScenarios.map(scenario => [
      scenario.scenarioId, scenario.manaShieldResidualExpiryPolicy
    ]),
    'paired metadata must retain each scenario policy explicitly');
  assert.equal(paired.rows.length, 4,
    'two lifecycle worlds each produce baseline and search-policy result rows');
  assert.equal(paired.traces.length, 4);
  for (const row of paired.rows) {
    assert.equal(row.manaShieldResidualExpiryPolicy,
      expectedPolicyByScenario.get(row.scenarioId),
      'each paired row must identify the lifecycle policy used by that scenario');
  }
  for (const trace of paired.traces) {
    assert.equal(trace.manaShieldResidualExpiryPolicy,
      expectedPolicyByScenario.get(trace.scenarioId),
      'each paired trace must identify the lifecycle policy used by that scenario');
  }

  const terminalRows = new Map(paired.rows.map(row => [row.scenarioId + ':' + row.policyArm, row]));
  const traceByBranch = new Map(paired.traces.map(trace => [trace.branchId, trace]));
  for (const scenario of pairedScenarios) {
    const baselineRow = terminalRows.get(scenario.scenarioId + ':material_baseline');
    const searchRow = terminalRows.get(scenario.scenarioId + ':search_policy');
    assert.ok(baselineRow && searchRow,
      'both paired policy arms must preserve the same scenario lifecycle attribution');
    for (const row of [baselineRow, searchRow]) {
      const trace = traceByBranch.get(row.branchId);
      assert.ok(trace, 'every paired branch row has its matching full trace');
      const ownerAfter = trace.finalState.find(unit => String(unit.id) === actorId);
      assert.ok(ownerAfter, 'the trace retains the Mana Shield owner through terminal state');
      assert.equal(ownerAfter.manaShieldLayer, null,
        'the final-turn Mana layer is cleared in every paired branch');
      assert.equal(ownerAfter.manaShieldTurns, 0);
      assert.equal(ownerAfter.shield,
        scenario.manaShieldResidualExpiryPolicy === 'discard_residual' ? 0 : 31,
        'the selected lifecycle hypothesis changes the actual final aggregate shield');
      const ledger = api.effects.inspectShieldLedger(ownerAfter);
      assert.equal(ledger.genericRemaining,
        scenario.manaShieldResidualExpiryPolicy === 'discard_residual' ? 0 : 31,
        'the retained alternative becomes generic shield rather than retaining a hidden Mana layer');
    }
  }
}

// The selected per-scenario lifecycle assumption participates in paired
// runner configuration identity. Replaying the exact same source-root identity,
// initial state and seed under the alternate assumption must not collide with
// a prior baseline/search cache or receipt namespace.
{
  const discardScenario = structuredClone(manaResidualPairedScenariosForConfigTest[0]);
  const retainScenario = structuredClone(discardScenario);
  retainScenario.manaShieldResidualExpiryPolicy = 'retain_as_generic_shield';
  assert.equal(discardScenario.scenarioId, retainScenario.scenarioId);
  assert.equal(discardScenario.randomSeed, retainScenario.randomSeed);
  assert.deepEqual(discardScenario.initialState, retainScenario.initialState);

  const runWithPolicy = scenario => Runner.runPairedCounterfactualSimulations({
    scenarios: [scenario],
    legalActionsProvider: standardProvider,
    opponentPolicy: createLowTargetOpponentSelector(),
    opponentPolicyId: lowTargetPolicy.id,
    opponentPolicyVersion: lowTargetPolicy.version,
    opponentPolicyConfigHash: DIGEST('f'),
    legalActionProviderId: 'r824-mana-residual-paired-legal-actions',
    legalActionProviderConfigHash: DIGEST('e'),
    perspectiveSide: 'ally',
    searchPlies: 2,
    nodeBudget: 16,
    maxPlies: 24,
    weights: {}
  });

  const discardRun = runWithPolicy(discardScenario);
  const retainRun = runWithPolicy(retainScenario);
  const rowFor = (run, arm) => run.rows.find(row => row.policyArm === arm);
  for (const arm of ['material_baseline', 'search_policy']) {
    const discardRow = rowFor(discardRun, arm);
    const retainRow = rowFor(retainRun, arm);
    assert.ok(discardRow && retainRow, arm + ' paired rows must exist in both hypothesis runs');
    assert.equal(discardRow.scenarioId, retainRow.scenarioId);
    assert.equal(discardRow.pairId, retainRow.pairId,
      'the controlled pair identity remains fixed for the same source-root and seed');
    assert.notEqual(discardRow.policyConfigHash, retainRow.policyConfigHash,
      'the lifecycle assumption must partition the ' + arm + ' config/receipt identity');
  }
}

const hypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
  matchId: 824,
  turnNo: 4,
  actorId,
  baselineState: baseScenario.initialState,
  sourceCursor: {
    sinceLogId: 100,
    lastLogId: 101,
    status: 'contiguous_response_batch_only'
  },
  hypothesisGroups: [{
    id: 'mechanics-root-skill-candidate-set',
    rationale: 'A synthetic mechanics alternative changes the controlled root\'s available skill candidates while preserving the complete opponent target roster.',
    evidenceRefs: ['fixture://r824/mechanics-candidate-union'],
    options: [
      {
        id: 'power-slash-available',
        assumption: 'The controlled root receives an additional Power Slash candidate against enemy-paladin-3.',
        evidenceClass: 'simulator_assumption',
        patches: []
      },
      {
        id: 'power-slash-unavailable',
        assumption: 'The alternate mechanics world withholds that optional Power Slash candidate while retaining every Slash target.',
        evidenceClass: 'simulator_assumption',
        patches: []
      }
    ]
  }]
});
assert.equal(hypothesisSet.scenarios.length, 2);
assert.equal(hypothesisSet.coverage.truncated, false);
assert.equal(hypothesisSet.hiddenStateSet.probabilitiesAssigned, false);

function createRolloutContextProvider({
  stateWorldCount = 2,
  opponentPolicies = [lowTargetPolicy, highTargetPolicy],
  horizonPlies = 32,
  maxTotalBranches = 1024,
  scaleFixture = false,
  reusePrevalidatedRootActionSet = false,
  reusePrevalidatedRootDecision = false,
  emptyRootCandidateWorldIndex = null,
  omitNativeEmptyMetadata = false,
  forgeNativeEmptyMetadata = false,
  swapNativeEmptyActionsOnSecondDescriptorRead = false,
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderIdentity = null
} = {}) {
  return function rolloutContextProvider({ initialState, scenario, worldIndex }) {
    const hypothesisOptions = Array.isArray(scenario.hypothesisTrace)
      ? scenario.hypothesisTrace.map(row => row.optionId) : [];
    const enableRootPowerSlash = hypothesisOptions.includes('power-slash-available');
    const excludeRootTargetId = hypothesisOptions.includes('root-target-5-restricted')
      ? 'enemy-paladin-5' : null;
    const legalActionsProvider = createLegalActionsProvider({
      enableRootPowerSlash,
      excludeRootTargetId,
      emptyRootCandidateSet: emptyRootCandidateWorldIndex === worldIndex,
      omitNativeEmptyMetadata,
      forgeNativeEmptyMetadata,
      swapNativeEmptyActionsOnSecondDescriptorRead
    });
    const stateWorlds = [];
    for (let stateIndex = 0; stateIndex < stateWorldCount; stateIndex += 1) {
      const worldState = structuredClone(initialState);
      if (scaleFixture) {
        // The controlled actor must get another real owner turn in every root
        // candidate branch. Keep two reachable opponents durable so an opening
        // Power Slash can eliminate its selected target without removing the
        // last legal target before the next controlled-actor decision. Reduce
        // only enemy attack power; the controlled side remains byte-for-byte
        // equal across mechanics worlds and R824 keeps its shared owner root.
        const durableTargetIds = new Set(['enemy-paladin-1', 'enemy-paladin-2']);
        const durableTargets = worldState.filter(unit => durableTargetIds.has(String(unit.id)));
        const baselineRootActor = initialState.find(unit => String(unit.id) === actorId);
        if (!baselineRootActor || durableTargets.length !== durableTargetIds.size) {
          throw new Error('R824 scale fixture is missing its root actor or durable opponents');
        }
        for (const target of durableTargets) {
          target.hp = 380000;
          target.maxHP = 380000;
        }
        for (const enemy of worldState.filter(unit => unit.side === 'enemy')) {
          enemy.attackCore = 1000;
        }
        assert.deepEqual(
          Runner.hashJson(worldState.filter(unit => unit.side === baselineRootActor.side)),
          Runner.hashJson(initialState.filter(unit => unit.side === baselineRootActor.side)),
          'the scale fixture may vary opponent mechanics/state but must preserve the complete controlled-side root'
        );
      }
      for (const enemy of worldState.filter(unit => unit.side === 'enemy')) {
        enemy.attackEquipment = stateWorldCount > 1
          ? Math.round(stateIndex * 350 / (stateWorldCount - 1)) : 0;
      }
      const engineScenario = {
        scenarioId: 'r824-mechanics-' + worldIndex + '-state-' + stateIndex,
        sourceMatchId: 'r824-synthetic-match-' + worldIndex + '-' + stateIndex,
        sourceMatchStartedAtMs: 100,
        sourceMatchFinalAtMs: 3000,
        scenarioStartedAtMs: 110,
        randomSeed: 82420 + worldIndex * 100 + stateIndex,
        initialActorId: actorId,
        initiativeOrder: baseScenario.initiativeOrder.slice(),
        initialStateCluster: 'r824-synthetic-mechanics-state-cluster',
        syntheticOnly: true,
        initialState: worldState
      };
      stateWorlds.push({
        worldId: 'r824-mechanics-' + worldIndex + '-state-world-' + stateIndex,
        evidenceClass: 'simulator_assumption',
        evidenceRef: 'fixture://r824/mechanics/' + worldIndex + '/state/' + stateIndex,
        evidenceSha256: DIGEST('0123456789abcdef'[stateIndex % 16]),
        scenario: engineScenario
      });
    }
    return {
      worlds: stateWorlds,
      opponentPolicies,
      legalActionsProvider,
      ...(chaosEruptionInputsProvider != null ? { chaosEruptionInputsProvider } : {}),
      ...(chaosRecoveryHealMultiplierProvider != null ? { chaosRecoveryHealMultiplierProvider } : {}),
      ...(chaosOwnerStartProviderIdentity != null ? { chaosOwnerStartProviderIdentity } : {}),
      legalActionProviderIdentity: {
        id: 'r824-synthetic-mechanics-world-legal-actions',
        version: '1',
        configSha256: DIGEST('c')
      },
      beliefProviderIdentity: {
        id: 'r824-synthetic-opponent-state-worlds',
        version: '1',
        configSha256: DIGEST('d'),
        sourceSha256: DIGEST('e')
      },
      worldInventory: { complete: false },
      decisionCursor: { turnNo: 4, actionIndex: 0, eventOrder: 0 },
      rolloutOptions: {
        continuationPolicy: 'material_baseline',
        horizonPlies,
        maxCandidates: 16,
        maxCells: stateWorldCount * opponentPolicies.length,
        // The largest 16×8 policy/state grid with 10 root candidates reserves
        // 1,280 branches, below the maintained 2,048 branch-page ceiling.
        maxTotalBranches,
        reusePrevalidatedRootActionSet,
        reusePrevalidatedRootDecision
      }
    };
  };
}
// A residual-expiry Engine assumption must survive the complete
// LiveHypothesis -> R824 immutable context -> synthetic Engine scenario path.
// The caller builds ordinary synthetic Engine worlds without knowing how to
// interpret the assumption; the maintained R824 consumer binds it centrally.
{
  const makeExpiryHypothesisSet = firstPolicy => {
    const alternatePolicy = firstPolicy === 'discard_residual'
      ? 'retain_as_generic_shield' : 'discard_residual';
    return LiveHypothesis.buildLiveHypothesisSet({
      matchId: 824,
      turnNo: 19,
      actorId,
      baselineState: baseScenario.initialState,
      sourceCursor: {
        sinceLogId: 900,
        lastLogId: 901,
        status: 'contiguous_response_batch_only'
      },
      hypothesisGroups: [{
        id: 'mana-shield-residual-expiry',
        rationale: 'The source root does not establish Mana Shield residual expiry, so bounded alternatives remain simulator-only.',
        evidenceRefs: ['fixture://r824/mana-residual-expiry'],
        options: [firstPolicy, alternatePolicy].map(policy => ({
          id: 'mana-residual-' + policy,
          assumption: policy === 'discard_residual'
            ? 'Discard the Mana Shield residual when its recipient-owned duration expires.'
            : 'Retain the Mana Shield residual as generic shield when Mana ownership expires.',
          evidenceClass: 'simulator_assumption',
          confidenceBand: 'unrated',
          evidenceRefs: ['fixture://r824/mana-residual-expiry/' + policy],
          patches: [],
          engineAssumptions: { manaShieldResidualExpiryPolicy: policy }
        }))
      }]
    });
  };

  for (const policy of ['discard_residual', 'retain_as_generic_shield']) {
    const expirySet = makeExpiryHypothesisSet(policy);
    assert.equal(expirySet.scenarios[0].manaShieldResidualExpiryPolicy, policy,
      'the trusted trace parser must materialize the exact policy on its immutable scenario');
    const originalPrepare = Runner.prepareCounterfactualRootDecision;
    let capturedPolicy = null;
    let capturedSynthetic = false;
    try {
      Runner.prepareCounterfactualRootDecision = function captureBoundManaPolicy(args) {
        capturedPolicy = args.scenario.manaShieldResidualExpiryPolicy;
        capturedSynthetic = args.scenario.syntheticOnly === true;
        throw new Error('stop after verifying the bound Engine scenario');
      };
      assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
        hypothesisSet: expirySet,
        actorId,
        baselineLegalActions,
        rolloutContextProvider(args) {
          const mapped = createRolloutContextProvider({
            // The R824 consumer requires at least two dense rollout worlds;
            // this probe only inspects world 0 before the Engine root preflight.
            stateWorldCount: 2,
            opponentPolicies: [lowTargetPolicy, highTargetPolicy]
          })({
            initialState: args.initialState,
            scenario: args.scenario,
            worldIndex: args.worldIndex
          });
          assert.equal(Object.hasOwn(mapped.worlds[0].scenario, 'manaShieldResidualExpiryPolicy'), false,
            'the generic rollout adapter must not silently invent or source a policy');
          return mapped;
        }
      }), /stop after verifying the bound Engine scenario/);
    } finally {
      Runner.prepareCounterfactualRootDecision = originalPrepare;
    }
    assert.equal(capturedPolicy, policy,
      'R824 must bind the exact hypothesis policy after context normalization and before Engine root preflight');
    assert.equal(capturedSynthetic, true,
      'the per-world policy is carried only by a simulator-owned synthetic Engine scenario');
  }

  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 824,
    turnNo: 20,
    actorId,
    baselineState: baseScenario.initialState,
    sourceCursor: {
      sinceLogId: 902,
      lastLogId: 903,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'invalid-mana-residual-expiry',
      rationale: 'Unsupported lifecycle labels are rejected before scenario construction.',
      evidenceRefs: ['fixture://r824/mana-residual-expiry/invalid'],
      options: [
        {
          id: 'invalid-policy',
          assumption: 'Invalid residual-expiry policy.',
          evidenceClass: 'simulator_assumption',
          patches: [],
          engineAssumptions: { manaShieldResidualExpiryPolicy: 'refresh_forever' }
        },
        {
          id: 'valid-alternative',
          assumption: 'A valid paired alternative that must not mask the invalid value.',
          evidenceClass: 'simulator_assumption',
          patches: [],
          engineAssumptions: { manaShieldResidualExpiryPolicy: 'discard_residual' }
        }
      ]
    }]
  }), /Mana Shield residual-expiry Engine assumption is duplicated or unsupported/,
  'unsupported policy values must reject at the trusted trace boundary');
}

const rolloutContextProvider = createRolloutContextProvider();


  
// A caller-supplied decision-point identity must bind the exact current
// post-owner-start root digest as well as actor, side, cursor and candidate set.
// This adversarial adapter-boundary case keeps every other identity field
// current while substituting only the root-state digest.
assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider(args) {
    const context = rolloutContextProvider(args);
    const preflight = Runner.prepareCounterfactualRootDecision({
      scenario: context.worlds[0].scenario,
      legalActionsProvider: context.legalActionsProvider,
      perspectiveSide: 'ally',
      continuationPolicy: context.rolloutOptions.continuationPolicy,
      maxCandidates: context.rolloutOptions.maxCandidates
    });
    assert.equal(preflight.actorId, actorId);
    assert.equal(preflight.side, 'ally');
    assert.notEqual(DIGEST('f'), preflight.decisionStateSha256);
    context.decisionPointIdentity = {
      schema: Ensemble.DECISION_POINT_SCHEMA,
      actorId: preflight.actorId,
      side: preflight.side,
      decisionCursor: context.decisionCursor,
      rootStateSha256: DIGEST('f'),
      candidateSetSha256: Runner.hashJson(preflight.legalActions),
      candidateCount: preflight.legalActions.length
    };
    return context;
  }
}), error => error?.code === 'STRATEGIC_R824_SOURCE_DECISION_POINT_MISMATCH',
'R824 must reject a source decision point with a matching actor/candidate/cursor but a different root-state digest');

const result = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider
});

// The conditional scorer may treat a mechanics world with no Native candidates
// as an explicit absence only when the producer-issued hidden metadata sidecar
// survives the R824 snapshot and R173 root preflight. The other mechanics world
// still returns its normal candidate set, so this exercises a real world-wise
// candidate union rather than an all-empty shortcut.
const nativeEmptyWorldResult = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider: createRolloutContextProvider({
    emptyRootCandidateWorldIndex: 0
  })
});
assert.equal(nativeEmptyWorldResult.ranking.candidateSetCoverage.complete, true,
  'a producer-bound Native empty-set disposition completes candidate coverage for the absent mechanics world: '
    + JSON.stringify({
      candidateSetCoverage: {
        complete: nativeEmptyWorldResult.ranking.candidateSetCoverage.complete,
        allWorlds: nativeEmptyWorldResult.ranking.candidateSetCoverage.allWorlds?.map(world => ({
          worldIndex: world.worldIndex,
          complete: world.complete,
          candidateCount: world.candidateCount,
          nativeEmptySetDisposition: world.nativeEmptySetDisposition
        }))
      },
      candidateAvailability: nativeEmptyWorldResult.ranking.rankedCandidates[0]?.availabilityByWorld?.map(world => ({
        worldIndex: world.worldIndex,
        nativeEmptySetDisposition: world.nativeEmptySetDisposition
      }))
    }));
assert.deepEqual(
  nativeEmptyWorldResult.ranking.candidateSetCoverage.allWorlds.map(world => world.candidateCount),
  [0, nativeEmptyWorldResult.ranking.candidateSetCoverage.allWorlds[1].candidateCount],
  'the first mechanics world must retain its explicit zero-candidate disposition while the second keeps its candidates'
);
assert.ok(nativeEmptyWorldResult.ranking.candidateSetCoverage.allWorlds[1].candidateCount > 0);
const nativeEmptyWorldCandidate = nativeEmptyWorldResult.ranking.rankedCandidates.find(row =>
  row.executionKey === LiveHypothesis.candidateExecutionIdentity(baselineLegalActions[0]));
assert.ok(nativeEmptyWorldCandidate);
assert.equal(nativeEmptyWorldCandidate.availabilityByWorld[0].nativeEmptySetDisposition.status,
  'explicit_complete_native_empty_set',
  'R824 must forward the issuer decision binding and exact Native skill disposition report to LiveHypothesis');
const nativeEmptyCandidateDisposition =
  nativeEmptyWorldCandidate.availabilityByWorld[0].candidateDisposition;
assert.equal(nativeEmptyCandidateDisposition.skillStatus, 'excluded');
const issuerProofForCandidate = nativeEmptyWorldCandidate.availabilityByWorld[0]
  .nativeEmptySetDisposition.excludedSkillDispositions.find(row =>
    row.skillName === (typeof baselineLegalActions[0].skill === 'string'
      ? baselineLegalActions[0].skill : baselineLegalActions[0].skill?.name));
assert.equal(issuerProofForCandidate?.reasonCode, 'availability_gate_blocked',
  'the explicit-empty proof summary must retain the issuer reason code');
assert.equal(nativeEmptyCandidateDisposition.dispositionReportSource, 'candidate_disposition_report',
  'LiveHypothesis must consume the separate R824 candidate/target projection for display, while the Native issuer report remains the empty-set proof');
assert.deepEqual(nativeEmptyCandidateDisposition.targetDisposition, { status: 'eligible' },
  'the scorer must use R824\'s separate target-disposition report without replacing the issuer proof report');
assert.equal(nativeEmptyWorldResult.ranking.probabilitiesAssigned, false);
assert.equal(nativeEmptyWorldResult.ranking.liveSubmissionAuthorized, false);

// A provider-result Proxy must not be able to return one genuine actions array
// for issuer verification and a different array during the later snapshot.
nativeEmptyActionDescriptorReadCounts.length = 0;
const descriptorSwapWorldResult =
  MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet,
    actorId,
    baselineLegalActions,
    rolloutContextProvider: createRolloutContextProvider({
      emptyRootCandidateWorldIndex: 0,
      swapNativeEmptyActionsOnSecondDescriptorRead: true
    })
  });
assert.equal(descriptorSwapWorldResult.ranking.candidateSetCoverage.complete, true,
  'the single descriptor snapshot retains the genuine Native empty-set proof');
assert.ok(nativeEmptyActionDescriptorReadCounts.length > 0,
  'the result Proxy must exercise the actions descriptor boundary');
for (let index = 0; index < nativeEmptyActionDescriptorReadCounts.length; index += 1) {
  assert.equal(nativeEmptyActionDescriptorReadCounts[index].count, 1,
    'the caller result actions descriptor must be observed exactly once');
}

// A caller can copy the exact metadata object from a genuine Native array,
// but attaching it to a different array does not reproduce issuer identity.
assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider: createRolloutContextProvider({
    emptyRootCandidateWorldIndex: 0,
    forgeNativeEmptyMetadata: true
  })
}), error => error?.code === 'STRATEGIC_R824_NATIVE_EMPTY_SET_ISSUER_INVALID',
'copying a genuine Native sidecar onto a caller-created array must not reproduce issuer identity');

// An empty array without a Native issuer sidecar is also not an empty-set receipt.
assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider: createRolloutContextProvider({
    emptyRootCandidateWorldIndex: 0,
    omitNativeEmptyMetadata: true
  })
}), error => error?.code === 'COUNTERFACTUAL_LEGAL_ACTION_SET_INCOMPLETE',
'an empty Native candidate array without the issuer sidecar must remain incomplete');

function semanticContinuationReceipt(receipt) {
  if (receipt == null) return null;
  return {
    schema: receipt.schema,
    transferability: receipt.transferability,
    syntheticOnly: receipt.syntheticOnly,
    rootDecisionPointIdentity: receipt.rootDecisionPointIdentity,
    rootCandidateSetIdentity: receipt.rootCandidateSetIdentity,
    rootCandidate: receipt.rootCandidate,
    sourceWorldIdentity: receipt.sourceWorldIdentity,
    opponentPolicyIdentity: receipt.opponentPolicyIdentity,
    simulatorIdentity: receipt.simulatorIdentity,
    utilityEvaluatorIdentity: receipt.utilityEvaluatorIdentity,
    trajectorySha256: receipt.trajectorySha256,
    trajectoryEventCount: receipt.trajectoryEventCount,
    terminalStateSha256: receipt.terminalStateSha256,
    terminalOutcome: receipt.terminalOutcome,
    continuation: receipt.continuation
  };
}

function semanticCandidateBindingReceipt(receipt) {
  if (receipt == null) return null;
  return {
    schema: receipt.schema,
    evaluationSchema: receipt.evaluationSchema,
    decisionPointSha256: receipt.decisionPointSha256,
    worldInventorySha256: receipt.worldInventorySha256,
    evaluationCoverageSha256: receipt.evaluationCoverageSha256,
    candidateSetBinding: receipt.candidateSetBinding,
    cells: receipt.cells.map(cell => ({
      worldId: cell.worldId,
      opponentPolicyIdentity: cell.opponentPolicyIdentity,
      candidateRows: cell.candidateRows.map(row => ({
        candidateIndex: row.candidateIndex,
        candidateHandle: row.candidateHandle,
        candidateExecutionIdentitySha256: row.candidateExecutionIdentitySha256
      }))
    }))
  };
}

function mechanicsWorldSemanticFingerprint(worlds) {
  return worlds.map(world => ({
    worldIndex: world.worldIndex,
    scenarioId: world.scenarioId,
    status: world.status,
    expectedCandidateCount: world.expectedCandidateCount,
    scoreableCandidateCount: world.scoreableCandidateCount,
    unresolvedRootCandidateCount: world.unresolvedRootCandidateCount,
    decisionPointIdentity: world.decisionPointIdentity,
    matrix: world.matrix ? {
      gridComplete: world.matrix.gridComplete,
      receiptGridComplete: world.matrix.receiptGridComplete,
      expectedCellCount: world.matrix.expectedCellCount,
      completedCellCount: world.matrix.completedCellCount,
      continuationReceiptCoverage: world.matrix.continuationReceiptCoverage,
      worldPolicyDiversity: world.matrix.worldPolicyDiversity,
      recommendationWithheldReasonCode: world.matrix.recommendationWithheldReasonCode,
      candidates: world.matrix.candidates,
      cells: world.matrix.cells.map(cell => ({
        worldId: cell.worldId,
        worldStateSha256: cell.worldStateSha256,
        knownnessSha256: cell.knownnessSha256,
        opponentPolicyIdentity: cell.opponentPolicyIdentity,
        status: cell.status,
        candidateOutcomes: cell.candidateOutcomes.map(row => ({
          candidateIndex: row.candidateIndex,
          candidateHandle: row.candidateHandle,
          utility: row.utility,
          completedPlies: row.completedPlies,
          continuationReceiptStatus: row.continuationReceiptStatus,
          receiptAvailable: row.receiptAvailable,
          continuationReceipt: semanticContinuationReceipt(row.continuationReceipt)
        }))
      }))
    } : null,
    candidateSetBindingReceipt: semanticCandidateBindingReceipt(world.candidateSetBindingReceipt)
  }));
}

assert.ok(result.worldPolicyEvaluations.every(world =>
  world.producerDiagnostics?.rolloutConfiguration?.reusePrevalidatedRootActionSet === false
    && world.producerDiagnostics?.rolloutConfiguration?.reusePrevalidatedRootDecision === false
    && world.producerDiagnostics?.cells?.every(cell =>
      cell.preparedRootDecisionReuse?.requested === false
        && cell.preparedRootDecisionReuse.reusedBranchCount === 0)),
'prepared-root reuse remains opt-in at the public mechanics consumer boundary');

// Opting in reaches the maintained R824 producer. The same synthetic mechanics,
// actor-state and response-policy grid must produce byte-equivalent matrix and
// ranking results; only the lower-level repeated root enumeration mode changes.
const reusedRootResult = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider: createRolloutContextProvider({
    reusePrevalidatedRootActionSet: true
  })
});
assert.ok(reusedRootResult.worldPolicyEvaluations.every(world =>
  world.producerDiagnostics?.rolloutConfiguration?.reusePrevalidatedRootActionSet === true),
'prepared-root reuse opt-in must reach every mechanics-world R824 producer cell');
assert.deepEqual(
  mechanicsWorldSemanticFingerprint(reusedRootResult.worldPolicyEvaluations),
  mechanicsWorldSemanticFingerprint(result.worldPolicyEvaluations),
  'prepared-root reuse must preserve candidate bindings, utilities, trajectories, terminal outcomes and continuation observations'
);
assert.ok(reusedRootResult.worldPolicyEvaluations.every((world, index) =>
  world.producerDiagnostics.rolloutConfigurationSha256
    !== result.worldPolicyEvaluations[index].producerDiagnostics.rolloutConfigurationSha256),
'rollout receipts/configuration must remain bound to the selected reuse mode');
assert.deepEqual(
  reusedRootResult.ranking,
  result.ranking,
  'prepared-root reuse must preserve the integrated conditional candidate ranking'
);

// The stronger root-state reuse path skips the repeated owner-start transaction
// as well as repeated root candidate enumeration. It is eligible only when
// there are no branch-sensitive Chaos providers, and it must preserve every
// terminal trace, continuation receipt and candidate ranking.
const reusedPreparedRootResult = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider: createRolloutContextProvider({
    reusePrevalidatedRootActionSet: true,
    reusePrevalidatedRootDecision: true
  })
});
assert.ok(reusedPreparedRootResult.worldPolicyEvaluations.every(world =>
  world.producerDiagnostics?.rolloutConfiguration?.reusePrevalidatedRootDecision === true
    && world.producerDiagnostics?.cells?.every(cell =>
      cell.preparedRootDecisionReuse?.requested === true
        && cell.preparedRootDecisionReuse.candidateBranchCount === cell.candidateCount
        && cell.preparedRootDecisionReuse.reusedBranchCount === cell.candidateCount)),
'prepared root-state reuse must reach every forced-root candidate branch in every mechanics-world R824 producer cell');
assert.deepEqual(
  mechanicsWorldSemanticFingerprint(reusedPreparedRootResult.worldPolicyEvaluations),
  mechanicsWorldSemanticFingerprint(result.worldPolicyEvaluations),
  'prepared root-state reuse must preserve exact trajectories, owner-start trace semantics, terminal outcomes and continuation receipts'
);
assert.deepEqual(
  reusedPreparedRootResult.ranking,
  result.ranking,
  'prepared root-state reuse must preserve the integrated conditional ranking'
);

assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider: createRolloutContextProvider({
    reusePrevalidatedRootActionSet: 'true'
  })
}), error => error instanceof TypeError
  && error.message === 'rolloutOptions.reusePrevalidatedRootActionSet must be Boolean',
'prepared-root action reuse must reject non-Boolean caller configuration before simulation');
assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider: createRolloutContextProvider({
    reusePrevalidatedRootDecision: 'true'
  })
}), error => error instanceof TypeError
  && error.message === 'rolloutOptions.reusePrevalidatedRootDecision must be Boolean',
'prepared root-state reuse must reject non-Boolean caller configuration before simulation');

assert.equal(result.schema, MechanicsR824.RESULT_SCHEMA);
assert.equal(result.probabilitiesAssigned, false);
assert.equal(result.liveSubmissionAuthorized, false);
assert.equal(result.ranking.probabilitiesAssigned, false);
assert.equal(result.ranking.candidateSetCoverage.complete, true);
assert.equal(result.ranking.candidateSetCoverage.variesAcrossWorlds, true);
assert.deepEqual(result.worldPolicyEvaluations.map(row => row.matrix.candidates.length), [10, 5],
  'each mechanics world must preserve its complete owner skill × target candidate set');
assert.equal(result.worldPolicyEvaluations.length, 2);
assert.ok(
  result.worldPolicyEvaluations.every(row => row.status === 'complete'),
  JSON.stringify(result.worldPolicyEvaluations.map(row => ({
    worldIndex: row.worldIndex,
    status: row.status,
    expectedCandidateCount: row.expectedCandidateCount,
    scoreableCandidateCount: row.scoreableCandidateCount,
    unresolvedRootCandidateCount: row.unresolvedRootCandidateCount,
    matrixStatus: row.matrix ? {
      gridComplete: row.matrix.gridComplete,
      receiptGridComplete: row.matrix.receiptGridComplete,
      expectedCellCount: row.matrix.expectedCellCount,
      completedCellCount: row.matrix.completedCellCount,
      receiptCoverage: row.matrix.continuationReceiptCoverage,
      candidates: row.matrix.candidates?.map(candidate => ({
        candidateHandle: candidate.candidateHandle,
        complete: candidate.complete,
        issuedReceiptCount: candidate.issuedReceiptCount
      }))
    } : null,
    producerDiagnostics: row.producerDiagnostics ?? null
  })))
);

for (const mechanicsWorld of result.worldPolicyEvaluations) {
  assert.deepEqual(mechanicsWorld.matrix.worldInventoryCoverage, {
    complete: false,
    scope: 'declared_subset_only',
    completenessEvidenceRef: null,
    completenessEvidenceSha256: null
  }, 'a complete declared cell grid must not erase the incomplete actor-state world inventory');
  assert.deepEqual(mechanicsWorld.coverageScope, {
    actorStateWorldInventory: 'declared_subset_only',
    worldPolicyCellGrid: 'complete_declared_grid',
    continuationReceipts: 'complete_for_declared_grid'
  });
  assert.deepEqual(mechanicsWorld.worldInventoryCoverage, mechanicsWorld.matrix.worldInventoryCoverage);
  assert.equal(mechanicsWorld.matrix.gridComplete, true);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.stateWorldCount, 2);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.worldIdCount, 2);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.opponentPolicyCount, 2);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.stateWorldDiversitySufficient, true);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.opponentPolicyDiversitySufficient, true);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.recommendationWithheldReasonCode, null);
  assert.equal(mechanicsWorld.matrix.receiptGridComplete, true);
  assert.equal(mechanicsWorld.matrix.expectedCellCount, 4);
  assert.equal(mechanicsWorld.matrix.completedCellCount, 4);
  assert.equal(mechanicsWorld.matrix.cells.length, 4);
  assert.ok(mechanicsWorld.matrix.cells.every(cell =>
    cell.candidateOutcomes.length === mechanicsWorld.matrix.candidates.length));
  assert.ok(mechanicsWorld.matrix.candidates.every(candidate =>
    candidate.complete === true
      && Number.isFinite(candidate.worstCaseUtility)
      && candidate.worstCaseUtility >= 0
      && candidate.worstCaseUtility <= 1));
  assert.ok(mechanicsWorld.matrix.cells.every(cell =>
    cell.candidateOutcomes.every(row => row.receiptAvailable === true
      && Ensemble.isSimulatorCreatedContinuationReceipt(row.continuationReceipt))));
  assert.equal(mechanicsWorld.candidateSetBindingReceipt.schema,
    Ensemble.CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA);
  assert.equal(mechanicsWorld.candidateSetBindingReceipt.worldInventorySha256,
    Runner.hashJson({ complete: false }),
    'the strategic consumer must retain the producer receipt binding for its declared-subset inventory');
}

const candidateIdentityParts = row => JSON.parse(row.executionKey);
const candidateTargetId = row => candidateIdentityParts(row)[2];
const omittedCandidate = result.ranking.rankedCandidates.find(row => {
  const identity = candidateIdentityParts(row);
  return identity[1] === 'Power Slash' && identity[2] === 'enemy-paladin-3';
});
assert.ok(omittedCandidate,
  'the mechanics candidate union must retain the root-only Power Slash candidate present in one mechanics world');
assert.equal(omittedCandidate.availabilityByWorld.length, 2);
assert.equal(omittedCandidate.availabilityByWorld[0].status, 'available');
assert.equal(omittedCandidate.availabilityByWorld[0].candidateDisposition.legalityStatus,
  'conditional_inferred_hypothesis_candidate');
assert.equal(omittedCandidate.availabilityByWorld[0].candidateDisposition.candidateOrigin,
  'hypothesis_generated_candidate');
assert.equal(omittedCandidate.availabilityByWorld[0].candidateDisposition.candidateDerivedFromHypothesis,
  true);
assert.equal(omittedCandidate.availabilityByWorld[0].candidateDisposition.targetDisposition.status, 'eligible');
assert.equal(omittedCandidate.availabilityByWorld[1].status, 'not_available');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.status, 'not_available');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.skillStatus, 'excluded');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.reasonCode,
  'TEST_MECHANICS_WORLD_CANDIDATE_GATE');
assert.equal(omittedCandidate.availabilityByWorld[1].candidateDisposition.targetDisposition.status, 'eligible',
  'the candidate difference is a root skill gate; the opponent target remains available');
assert.equal(omittedCandidate.worstCaseScore, null,
  'a world-specific candidate cannot receive an all-world maximin score');

const commonCandidate = result.ranking.rankedCandidates.find(row =>
  candidateIdentityParts(row)[1] === 'Slash' && candidateTargetId(row) === 'enemy-paladin-1');
assert.ok(commonCandidate);
assert.equal(commonCandidate.availability.presentWorldCount, 2);
assert.ok(commonCandidate.worldCount >= 2);

 // Distinct world IDs cannot manufacture semantic diversity. Reuse the first
 // actor-state payload under the second ID while preserving the complete
 // producer-issued world × policy receipts; the consumer must retain the
 // diagnostics and retain conditional known-subset scores.
const aliasedWorldResult = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider(args) {
    const context = rolloutContextProvider(args);
    context.worldInventory = {
      complete: true,
      completenessEvidenceRef: 'fixture://r824/complete-actor-state-world-inventory',
      completenessEvidenceSha256: DIGEST('c')
    };
    context.worlds[1].scenario.initialState =
      structuredClone(context.worlds[0].scenario.initialState);
    return context;
  }
});
assert.equal(aliasedWorldResult.ranking.candidateSetCoverage.complete, true,
  'candidate-set enumeration remains complete for the explicitly enumerated conditional subset');
for (const mechanicsWorld of aliasedWorldResult.worldPolicyEvaluations) {
  assert.deepEqual(mechanicsWorld.matrix.worldInventoryCoverage, {
    complete: true,
    scope: 'declared_complete_inventory',
    completenessEvidenceRef: 'fixture://r824/complete-actor-state-world-inventory',
    completenessEvidenceSha256: DIGEST('c')
  });
  assert.equal(mechanicsWorld.coverageScope.actorStateWorldInventory,
    'declared_complete_inventory');
  assert.equal(mechanicsWorld.matrix.gridComplete, true);
  assert.equal(mechanicsWorld.matrix.receiptGridComplete, true);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.worldIdCount, 2);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.stateWorldCount, 1);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.stateWorldDiversitySufficient, false);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.opponentPolicyDiversitySufficient, true);
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.conditionalScope.stateWorld,
    'single_semantic_state_world_conditional');
  assert.equal(mechanicsWorld.matrix.worldPolicyDiversity.recommendationWithheldReasonCode, null);
  assert.equal(mechanicsWorld.status, 'complete');
  assert.ok(mechanicsWorld.matrix.candidates.every(candidate =>
    candidate.complete === true && Number.isFinite(candidate.worstCaseUtility)));
}
const aliasedCommonCandidate = aliasedWorldResult.ranking.rankedCandidates.find(row =>
  candidateIdentityParts(row)[1] === 'Slash' && candidateTargetId(row) === 'enemy-paladin-1');
assert.ok(aliasedCommonCandidate);
assert.ok(Number.isFinite(aliasedCommonCandidate.worstCaseScore),
  'semantic alias diagnostics must not block a fully scored known-subset candidate');

assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
  hypothesisSet,
  actorId,
  baselineLegalActions,
  rolloutContextProvider({ initialState, scenario, worldIndex }) {
    const context = rolloutContextProvider({ initialState, scenario, worldIndex });
    context.worlds = context.worlds.slice(0, 1);
    return context;
  }
}), /worlds must be an ordinary dense array with at least 2 entries|worlds.*at least 2 entries/);

// Execute the maintained R824 mechanics-world → actor-state → response-policy
// consumer at representative and stress scales. These are real Engine rollouts
// over a fully enumerated synthetic 5v5 fixture, not precomputed utility rows.
const { performance } = require('node:perf_hooks');

// Keep the original focused two-world consumer proof above, then exercise a
// second independent root-reach dimension at integrated representative scale.
// The benchmark uses a distinct, explicitly synthetic owner baseline: the
// controlled actor's stronger attack is part of the one shared source state,
// not a per-mechanics-world patch. This permits a real Slash to remove the
// durable target within the unchanged 32-ply continuation while all four
// mechanics worlds retain byte-identical controlled-side state.
const scaleBaseState = structuredClone(baseScenario.initialState);
const scaleRootActor = scaleBaseState.find(unit => String(unit.id) === actorId);
if (!scaleRootActor) throw new Error('R824 scale baseline is missing its controlled actor');
scaleRootActor.attackCore = 260000;
const scaleHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
  matchId: 824,
  turnNo: 5,
  actorId,
  baselineState: scaleBaseState,
  sourceCursor: {
    sinceLogId: 200,
    lastLogId: 201,
    status: 'contiguous_response_batch_only'
  },
  hypothesisGroups: [
    {
      id: 'scale-root-power-slash-availability',
      rationale: 'A bounded synthetic mechanics alternative controls the additional root Power Slash candidate family.',
      evidenceRefs: ['fixture://r824/scale/power-slash'],
      options: [
        {
          id: 'power-slash-available',
          assumption: 'The root actor has the conditional Power Slash candidate family.',
          evidenceClass: 'simulator_assumption',
          patches: []
        },
        {
          id: 'power-slash-unavailable',
          assumption: 'The root actor does not have the conditional Power Slash candidate family.',
          evidenceClass: 'simulator_assumption',
          patches: []
        }
      ]
    },
    {
      id: 'scale-root-target-reach',
      rationale: 'An independent synthetic mechanics alternative controls whether the root actor can reach the fifth opponent while keeping all ten actors in the state.',
      evidenceRefs: ['fixture://r824/scale/root-target-reach'],
      options: [
        {
          id: 'root-target-5-reachable',
          assumption: 'The controlled root actor can target the fifth opposing unit.',
          evidenceClass: 'simulator_assumption',
          patches: []
        },
        {
          id: 'root-target-5-restricted',
          assumption: 'A root-specific reach gate excludes the fifth opposing unit from the controlled actor candidate set.',
          evidenceClass: 'simulator_assumption',
          patches: []
        }
      ]
    }
  ]
});
assert.equal(scaleHypothesisSet.scenarios.length, 4);
assert.equal(scaleHypothesisSet.coverage.truncated, false);
assert.equal(scaleHypothesisSet.hiddenStateSet.probabilitiesAssigned, false);

function createScalePolicies(count) {
  return Array.from({ length: count }, (_, index) => Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-integrated-scale-policy-' + String(index + 1).padStart(2, '0'),
    version: 'r376-r824-integrated-scale-v1',
    seed: 82480 + index,
    defaultProfile: {
      rotationSlots: [responseSkill],
      targetType: index % 2 === 0 ? 'st_low' : 'st_high'
    }
  }));
}

function percentile(samples, fraction) {
  if (!samples.length) return null;
  const ordered = samples.slice().sort((left, right) => left - right);
  return ordered[Math.min(ordered.length - 1, Math.ceil(ordered.length * fraction) - 1)];
}

function runIntegratedR824ScaleBenchmark({
  label,
  stateWorldCount,
  policyCount,
  reusePrevalidatedRootDecision = true
}) {
  const policies = createScalePolicies(policyCount);
  assert.equal(new Set(policies.map(policy => policy.id)).size, policyCount,
    'every benchmark response policy must have a distinct identity');
  const beforeMemory = process.memoryUsage();
  const startedAt = performance.now();
  const result = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet: scaleHypothesisSet,
    actorId,
    baselineLegalActions,
    rolloutContextProvider: createRolloutContextProvider({
      stateWorldCount,
      opponentPolicies: policies,
      horizonPlies: 32,
      maxTotalBranches: 2048,
      scaleFixture: true,
      reusePrevalidatedRootActionSet: true,
      reusePrevalidatedRootDecision
    })
  });
  const wallClockMs = performance.now() - startedAt;
  const afterMemory = process.memoryUsage();
  const expectedCellsPerMechanicsWorld = stateWorldCount * policyCount;
  const expectedCellCount = scaleHypothesisSet.scenarios.length * expectedCellsPerMechanicsWorld;
  const expectedCandidateCounts = [10, 8, 5, 4];
  assert.equal(result.worldPolicyEvaluations.length, scaleHypothesisSet.scenarios.length);
  assert.equal(result.probabilitiesAssigned, false);
  assert.equal(result.liveSubmissionAuthorized, false);

  const cellLatenciesMs = [];
  const workloadResources = [];
  let completedCellCount = 0;
  let omittedCellCount = 0;
  let expectedReceiptCount = 0;
  let issuedReceiptCount = 0;
  let unavailableReceiptCount = 0;
  let omittedReceiptCount = 0;
  let notScheduledReceiptCount = 0;
  const unavailableReceiptReasonCounts = Object.create(null);
  let candidateOutcomeCount = 0;
  const mechanicsWorlds = result.worldPolicyEvaluations.map((world, index) => {
    assert.equal(world.status, 'complete',
      label + ' mechanics world ' + index + ' failed: ' + JSON.stringify({
        matrix: world.matrix ? {
          gridComplete: world.matrix.gridComplete,
          receiptGridComplete: world.matrix.receiptGridComplete,
          expectedCellCount: world.matrix.expectedCellCount,
          completedCellCount: world.matrix.completedCellCount,
          receiptCoverage: world.matrix.continuationReceiptCoverage,
          candidates: world.matrix.candidates.map(candidate => ({
            candidateIndex: candidate.candidateIndex,
            complete: candidate.complete,
            issuedReceiptCount: candidate.issuedReceiptCount,
            expectedCellCount: candidate.expectedCellCount
          }))
        } : null,
        workload: world.producerDiagnostics?.performance?.workload,
        cells: world.producerDiagnostics?.cells
      }));
    assert.equal(world.matrix.gridComplete, true);
    assert.equal(world.matrix.receiptGridComplete, true);
    assert.equal(world.matrix.expectedCellCount, expectedCellsPerMechanicsWorld);
    assert.equal(world.matrix.completedCellCount, expectedCellsPerMechanicsWorld);
    assert.equal(world.matrix.candidates.length, expectedCandidateCounts[index],
      label + ' must retain each mechanics world\'s own complete candidate set');
    assert.ok(world.matrix.candidates.every(candidate => candidate.complete === true));
    const coverage = world.matrix.continuationReceiptCoverage;
    assert.equal(coverage.expectedReceiptCount,
      expectedCellsPerMechanicsWorld * expectedCandidateCounts[index]);
    assert.equal(coverage.issuedReceiptCount, coverage.expectedReceiptCount);
    assert.equal(coverage.unavailableReceiptCount, 0);
    assert.equal(coverage.omittedCellReceiptCount, 0);
    assert.equal(coverage.notScheduledReceiptCount, 0);

    const performanceReport = world.producerDiagnostics.performance;
    assert.equal(performanceReport.workload.expectedCellCount, expectedCellsPerMechanicsWorld);
    assert.equal(performanceReport.workload.completedCellCount, expectedCellsPerMechanicsWorld);
    assert.equal(performanceReport.workload.omittedCellCount, 0);
    assert.equal(performanceReport.workload.continuationReceiptCount, coverage.expectedReceiptCount);
    assert.equal(performanceReport.workload.continuationReceiptUnavailableCount, 0);
    assert.equal(performanceReport.workload.horizonPlies, 32);
    assert.equal(performanceReport.schedule.exhausted, true);
    const cellDiagnostics = world.producerDiagnostics.cells;
    assert.equal(cellDiagnostics.length, expectedCellsPerMechanicsWorld);
    assert.ok(cellDiagnostics.every(cell => cell.status === 'complete'
      && Number.isFinite(cell.durationMs) && cell.durationMs >= 0));
    cellLatenciesMs.push(...cellDiagnostics.map(cell => cell.durationMs));
    completedCellCount += performanceReport.workload.completedCellCount;
    omittedCellCount += performanceReport.workload.omittedCellCount;
    expectedReceiptCount += coverage.expectedReceiptCount;
    issuedReceiptCount += coverage.issuedReceiptCount;
    unavailableReceiptCount += coverage.unavailableReceiptCount;
    omittedReceiptCount += coverage.omittedCellReceiptCount;
    notScheduledReceiptCount += coverage.notScheduledReceiptCount;
    for (const [reason, count] of Object.entries(
      performanceReport.workload.continuationReceiptUnavailableReasonCounts || {}
    )) {
      unavailableReceiptReasonCounts[reason] =
        (unavailableReceiptReasonCounts[reason] || 0) + count;
    }
    candidateOutcomeCount += performanceReport.workload.candidateOutcomeCount;
    workloadResources.push(performanceReport.resources);
    return {
      mechanicsWorldId: world.scenarioId,
      rootCandidateCount: expectedCandidateCounts[index],
      actorStateWorldCount: stateWorldCount,
      opponentPolicyCount: policyCount,
      expectedCellCount: performanceReport.workload.expectedCellCount,
      completedCellCount: performanceReport.workload.completedCellCount,
      continuationReceiptCoverage: {
        expectedReceiptCount: coverage.expectedReceiptCount,
        issuedReceiptCount: coverage.issuedReceiptCount,
        unavailableReceiptCount: coverage.unavailableReceiptCount,
        omittedCellReceiptCount: coverage.omittedCellReceiptCount,
        notScheduledReceiptCount: coverage.notScheduledReceiptCount,
        unavailableReasonCounts:
          performanceReport.workload.continuationReceiptUnavailableReasonCounts || {}
      },
      continuationReceiptCount: coverage.issuedReceiptCount,
      candidateOutcomeCount: performanceReport.workload.candidateOutcomeCount,
      engineLatencyMs: performanceReport.latencyMs,
      engineThroughput: performanceReport.throughput,
      engineResources: performanceReport.resources
    };
  });

  assert.equal(completedCellCount, expectedCellCount);
  assert.equal(omittedCellCount, 0);
  assert.equal(issuedReceiptCount, expectedReceiptCount);
  assert.equal(unavailableReceiptCount, 0);
  assert.equal(omittedReceiptCount, 0);
  assert.equal(notScheduledReceiptCount, 0);
  assert.deepEqual({ ...unavailableReceiptReasonCounts }, {});
  assert.equal(cellLatenciesMs.length, expectedCellCount);
  assert.ok(Number.isFinite(wallClockMs) && wallClockMs > 0);
  const report = {
    schema: 'veyra.r824.integrated_rollout_capacity.v1',
    label,
    preparedRootDecisionReuseEnabled: reusePrevalidatedRootDecision,
    evidenceClass: 'simulator_assumption',
    syntheticOnly: true,
    horizonPlies: 32,
    mechanics: {
      independentDimensions: [
        'root Power Slash candidate availability',
        'root target-5 reach eligibility'
      ],
      candidateFamilies: ['Slash', 'Power Slash'],
      terminalReceiptCompletenessRequired: true,
      durableReachableOpponents: ['enemy-paladin-1', 'enemy-paladin-2'].map(unitId => ({
        unitId,
        hp: 380000,
        maxHP: 380000,
        opponentAttackCore: 1000
      })),
      sharedControlledActorAttackCore: 260000,
      slashDamageBeforeTargetModifiers: 130000,
      maximumOwnerActionsWithinHorizon: 4,
      controlledSideStatePreservedAcrossMechanicsWorlds: true
    },
    dimensions: {
      mechanicsWorldCount: scaleHypothesisSet.scenarios.length,
      actorStateWorldsPerMechanicsWorld: stateWorldCount,
      opponentPoliciesPerMechanicsWorld: policyCount,
      completedCells: expectedCellCount
    },
    candidateCountsByMechanicsWorld: expectedCandidateCounts,
    coverage: {
      expectedCellCount,
      completedCellCount,
      omittedCellCount,
      expectedContinuationReceiptCount: expectedReceiptCount,
      issuedContinuationReceiptCount: issuedReceiptCount,
      unavailableContinuationReceiptCount: unavailableReceiptCount,
      omittedContinuationReceiptCount: omittedReceiptCount,
      notScheduledContinuationReceiptCount: notScheduledReceiptCount,
      unavailableReceiptReasonCounts: { ...unavailableReceiptReasonCounts },
      candidateOutcomeCount
    },
    latencyMs: {
      sampleCount: cellLatenciesMs.length,
      p50: percentile(cellLatenciesMs, 0.50),
      p95: percentile(cellLatenciesMs, 0.95),
      p99: percentile(cellLatenciesMs, 0.99),
      wallClock: wallClockMs
    },
    throughput: {
      cellsPerSecond: completedCellCount * 1000 / wallClockMs,
      candidateOutcomesPerSecond: candidateOutcomeCount * 1000 / wallClockMs,
      continuationReceiptsPerSecond: issuedReceiptCount * 1000 / wallClockMs
    },
    processMemoryBytes: {
      heapUsedDelta: afterMemory.heapUsed - beforeMemory.heapUsed,
      rssDelta: afterMemory.rss - beforeMemory.rss
    },
    engineResourcesByMechanicsWorld: workloadResources,
    mechanicsWorlds
  };
  assert.ok(Number.isFinite(report.latencyMs.p50));
  assert.ok(Number.isFinite(report.latencyMs.p95));
  assert.ok(Number.isFinite(report.latencyMs.p99));
  assert.ok(Number.isFinite(report.throughput.cellsPerSecond));
  process.stdout.write('R824_INTEGRATED_SCALE ' + JSON.stringify(report) + '\n');
  return {
    report,
    semanticFingerprint: mechanicsWorldSemanticFingerprint(result.worldPolicyEvaluations),
    ranking: result.ranking
  };
}

// Pair identical scenarios, worlds, policy IDs/configurations and seeds with
// prepared-root reuse disabled and enabled. Normal CI uses a representative
// 16-cell grid; the original 64-cell comparison remains opt-in. The semantic
// fingerprint includes every candidate outcome, terminal state and receipt.
const representativeStateWorldCount = RUN_R824_EXTENDED_SCALE_BENCHMARK ? 4 : 2;
const representativePolicyCount = RUN_R824_EXTENDED_SCALE_BENCHMARK ? 4 : 2;
const representativeCellCount = representativeStateWorldCount * representativePolicyCount;
const representativeGridCellCount = scaleHypothesisSet.scenarios.length * representativeCellCount;
const representativeLabel = 'representative-' + String(representativeGridCellCount);
const representativeBaseline = runIntegratedR824ScaleBenchmark({
  label: representativeLabel + '-baseline',
  stateWorldCount: representativeStateWorldCount,
  policyCount: representativePolicyCount,
  reusePrevalidatedRootDecision: false
});
const representativeScale = runIntegratedR824ScaleBenchmark({
  label: representativeLabel + '-prepared-root-reuse',
  stateWorldCount: representativeStateWorldCount,
  policyCount: representativePolicyCount,
  reusePrevalidatedRootDecision: true
});
assert.deepEqual(
  representativeScale.semanticFingerprint,
  representativeBaseline.semanticFingerprint,
  'paired representative workload must preserve complete candidate/continuation semantics'
);
assert.deepEqual(
  representativeScale.ranking,
  representativeBaseline.ranking,
  'paired representative workload must preserve ranking exactly'
);
const pairedRepresentative = {
  schema: 'veyra.r824.paired_prepared_root_benchmark.v1',
  evidenceClass: 'simulator_assumption',
  syntheticOnly: true,
  workload: {
    mechanicsWorlds: scaleHypothesisSet.scenarios.length,
    actorStateWorldsPerMechanicsWorld: representativeStateWorldCount,
    opponentPoliciesPerMechanicsWorld: representativePolicyCount,
    completedCells: representativeGridCellCount,
    horizonPlies: 32,
    matchingPolicyIdentitiesAndSeeds: true,
    semanticOutputsExactlyEqual: true,
    continuationReceiptCoverageExactlyEqual: true
  },
  baseline: {
    enabled: false,
    wallClockMs: representativeBaseline.report.latencyMs.wallClock,
    cellLatencyMs: representativeBaseline.report.latencyMs,
    throughput: representativeBaseline.report.throughput,
    processMemoryBytes: representativeBaseline.report.processMemoryBytes
  },
  preparedRootReuse: {
    enabled: true,
    wallClockMs: representativeScale.report.latencyMs.wallClock,
    cellLatencyMs: representativeScale.report.latencyMs,
    throughput: representativeScale.report.throughput,
    processMemoryBytes: representativeScale.report.processMemoryBytes
  },
  delta: {
    wallClockMs: representativeBaseline.report.latencyMs.wallClock
      - representativeScale.report.latencyMs.wallClock,
    wallClockSpeedupRatio: representativeBaseline.report.latencyMs.wallClock
      / representativeScale.report.latencyMs.wallClock,
    wallClockImprovementPercent: 100 * (
      representativeBaseline.report.latencyMs.wallClock
      - representativeScale.report.latencyMs.wallClock
    ) / representativeBaseline.report.latencyMs.wallClock,
    heapUsedDeltaBytesSaved: representativeBaseline.report.processMemoryBytes.heapUsedDelta
      - representativeScale.report.processMemoryBytes.heapUsedDelta,
    rssDeltaBytesSaved: representativeBaseline.report.processMemoryBytes.rssDelta
      - representativeScale.report.processMemoryBytes.rssDelta
  }
};
assert.ok(Number.isFinite(pairedRepresentative.delta.wallClockSpeedupRatio));
process.stdout.write('R824_INTEGRATED_PAIRED_SCALE '
  + JSON.stringify(pairedRepresentative) + '\n');

assert.deepEqual(
  representativeScale.report.candidateCountsByMechanicsWorld,
  representativeBaseline.report.candidateCountsByMechanicsWorld,
  'paired representative runs must retain identical per-world candidate counts'
);
const expectedRepresentativeReceipts = representativeCellCount
  * representativeScale.report.candidateCountsByMechanicsWorld
    .reduce((total, count) => total + count, 0);
assert.equal(representativeScale.report.dimensions.mechanicsWorldCount, 4);
assert.equal(representativeScale.report.dimensions.completedCells, representativeGridCellCount);
assert.equal(representativeScale.report.coverage.expectedContinuationReceiptCount,
  expectedRepresentativeReceipts);
assert.equal(representativeScale.report.coverage.issuedContinuationReceiptCount,
  expectedRepresentativeReceipts);
if (RUN_R824_EXTENDED_SCALE_BENCHMARK) {
  const stressScale = runIntegratedR824ScaleBenchmark({
    label: 'stress-256-prepared-root-reuse',
    stateWorldCount: 8,
    policyCount: 8,
    reusePrevalidatedRootDecision: true
  });
  assert.equal(stressScale.report.dimensions.mechanicsWorldCount, 4);
  assert.equal(stressScale.report.dimensions.completedCells, 256);
  assert.equal(stressScale.report.coverage.expectedContinuationReceiptCount, 1728);
  assert.equal(stressScale.report.coverage.issuedContinuationReceiptCount, 1728);
}


{
  // Native support candidates use their own provider coverage. In particular,
  // Heal's living-same-side target set must not be evaluated against the
  // attack provider's living-opponent target set.
  const clericScenario = structuredClone(baseScenario);
  const clericActor = clericScenario.initialState.find(unit => String(unit.id) === actorId);
  clericActor.class = 'Cleric';
  const clericHealTarget = clericScenario.initialState.find(unit => unit.id === 'ally-paladin-2');
  clericHealTarget.hp = 200000;
  for (const unit of clericScenario.initialState.filter(row => row.side === 'ally')) {
    unit.poisonTurns = 0;
    unit.miracleThreadHealCut = 0;
  }

  function createClericHealProvider(healEnabled) {
    const declaredSkillNames = Runner.listCatalogAttackSkills('Cleric');
    const declaredNativeActionNames = Runner.listCatalogNativeActionSkills('Cleric');
    const healTargetIdsFor = roster => roster
      .filter(unit => unit.slotVacant !== true && unit.side === 'ally'
        && unit.alive === true && unit.hp > 0)
      .map(unit => String(unit.id));
    return function clericLegalActionsProvider(roster, currentActorId) {
      if (String(currentActorId) !== actorId) return standardProvider(roster, currentActorId);
      const actor = roster.find(unit => String(unit.id) === actorId);
      const attackTargetIds = roster
        .filter(unit => unit.slotVacant !== true && unit.side !== actor.side
          && unit.alive === true && unit.hp > 0)
        .map(unit => String(unit.id)).sort();
      const attackTargetSet = new Set(attackTargetIds);
      const attackExcludedUnits = roster.filter(unit => !attackTargetSet.has(String(unit.id)))
        .map(unit => ({
          unitId: String(unit.id),
          reason: 'The unit is not a living opposing attack target.',
          evidence: FIXTURE_EVIDENCE
        }));
      const healTargetIds = healTargetIdsFor(roster);
      const healTargetSet = new Set(healTargetIds);
      const healExcludedUnits = roster.filter(unit => !healTargetSet.has(String(unit.id)))
        .map(unit => ({
          unitId: String(unit.id),
          reason: 'The unit is not a living same-side Heal recipient.',
          evidence: FIXTURE_EVIDENCE
        }));
      const actions = attackTargetIds.map(targetId => ({
        actionId: 'r824-cleric-root:Slash:' + targetId,
        actorId,
        skill: 'Slash',
        kind: 'atk',
        targetId,
        turnBonus: 1
      }));
      if (healEnabled) {
        for (const targetId of healTargetIds) {
          actions.push({
            actionId: 'r824-cleric-root:Heal:' + targetId,
            actorId,
            skill: 'Heal',
            kind: 'heal',
            targetId,
            targetIds: [],
            targetCount: 1,
            turnBonus: 1,
            resourceTransition: null,
            tokenTransition: {
              cost: SkillRules.getSkill('Heal').cost,
              gain: 0,
              max: actor.tokensMax,
              costPhase: 'after_action',
              gainPhase: 'after_action',
              gainOnlyIfActorAlive: true
            },
            tokenTransitionEvidence: FIXTURE_EVIDENCE,
            healMultiplier: 1,
            healMultiplierComplete: true,
            healMultiplierStage: 'pre_poison'
          });
        }
      }
      const availableSkills = new Set(['Slash']);
      const excludedSkills = declaredSkillNames.filter(name => !availableSkills.has(name))
        .map(skillName => ({
          skillName,
          status: 'excluded',
          reasonCode: 'test_fixture_attack_skill_exclusion',
          reason: 'The synthetic Cleric fixture exposes Slash as its only attack action.',
          evidence: FIXTURE_EVIDENCE
        }));
      const nativeActionNames = healEnabled ? ['Heal'] : [];
      const excludedNativeActions = declaredNativeActionNames
        .filter(skillName => !nativeActionNames.includes(skillName))
        .map(skillName => ({
          skillName,
          status: 'excluded',
          reasonCode: 'TEST_MECHANICS_WORLD_NATIVE_ACTION_GATE',
          reason: skillName === 'Heal'
            ? 'This synthetic mechanics world withholds the optional Heal action.'
            : 'The synthetic Cleric fixture does not model this native action.',
          evidence: FIXTURE_EVIDENCE
        }));
      const nativeActionTargetCoverage = healEnabled ? [{
        skillName: 'Heal',
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleUnitIds: healTargetIds,
        excludedUnits: healExcludedUnits
      }] : [];
      return {
        complete: true,
        evidence: FIXTURE_EVIDENCE,
        coverage: {
          evaluatedUnitIds: roster.map(unit => String(unit.id)),
          eligibleTargetIds: attackTargetIds,
          excludedUnits: attackExcludedUnits,
          declaredSkillNames,
          skillNames: ['Slash'],
          excludedSkills,
          unresolvedSkills: [],
          nativeActionNames,
          excludedNativeActions,
          unresolvedNativeActions: [],
          nativeActionTargetCoverage,
          actionSetCompleteness: 'complete',
          trainingEligible: false,
          winProbabilityEligible: false,
          fixtureQualification: 'synthetic_test_only'
        },
        actions
      };
    };
  }

  const clericBaselineProvider = createClericHealProvider(false);
  const clericBaselineLegalActions = Runner.prepareCounterfactualRootDecision({
    scenario: clericScenario,
    legalActionsProvider: clericBaselineProvider,
    perspectiveSide: 'ally',
    continuationPolicy: 'material_baseline',
    maxCandidates: 16
  }).legalActions;
  const clericHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 824,
    turnNo: 7,
    actorId,
    baselineState: clericScenario.initialState,
    sourceCursor: { sinceLogId: 120, lastLogId: 121, status: 'contiguous_response_batch_only' },
    hypothesisGroups: [{
      id: 'native-heal-mechanics-availability',
      rationale: 'A synthetic mechanics alternative changes native Heal availability while retaining the same owner root state.',
      evidenceRefs: ['fixture://r824/native-heal-disposition'],
      options: [
        {
          id: 'heal-enabled',
          assumption: 'Native Heal is available in this mechanics world.',
          evidenceClass: 'simulator_assumption',
          patches: []
        },
        {
          id: 'heal-excluded',
          assumption: 'Native Heal is excluded in this mechanics world.',
          evidenceClass: 'simulator_assumption',
          patches: []
        }
      ]
    }]
  });
  const clericResult = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet: clericHypothesisSet,
    actorId,
    baselineLegalActions: clericBaselineLegalActions,
    rolloutContextProvider({ initialState, scenario, worldIndex }) {
      const healEnabled = scenario.hypothesisTrace[0]?.optionId === 'heal-enabled';
      const worlds = [];
      for (let stateIndex = 0; stateIndex < 2; stateIndex += 1) {
        const worldState = structuredClone(initialState);
        const profiledEnemy = worldState.find(unit => String(unit.id) === 'enemy-paladin-1');
        profiledEnemy.attackEquipment = 100 + stateIndex * 350;
        worlds.push({
          worldId: 'r824-cleric-' + worldIndex + '-state-' + stateIndex,
          evidenceClass: 'simulator_assumption',
          evidenceRef: 'fixture://r824/cleric/' + worldIndex + '/state/' + stateIndex,
          evidenceSha256: DIGEST(stateIndex === 0 ? 'f' : '9'),
          scenario: {
            scenarioId: 'r824-cleric-' + worldIndex + '-state-' + stateIndex,
            sourceMatchId: 'r824-synthetic-cleric-match-' + worldIndex + '-' + stateIndex,
            sourceMatchStartedAtMs: 100,
            sourceMatchFinalAtMs: 3000,
            scenarioStartedAtMs: 110,
            randomSeed: 82440 + worldIndex * 10 + stateIndex,
            initialActorId: actorId,
            initiativeOrder: baseScenario.initiativeOrder.slice(),
            initialStateCluster: 'r824-synthetic-cleric-state-cluster',
            syntheticOnly: true,
            initialState: worldState
          }
        });
      }
      return {
        worlds,
        opponentPolicies: [lowTargetPolicy, highTargetPolicy],
        legalActionsProvider: createClericHealProvider(healEnabled),
        legalActionProviderIdentity: {
          id: 'r824-synthetic-cleric-legal-actions',
          version: '1',
          configSha256: DIGEST('c')
        },
        beliefProviderIdentity: {
          id: 'r824-synthetic-cleric-opponent-state-worlds',
          version: '1',
          configSha256: DIGEST('d'),
          sourceSha256: DIGEST('e')
        },
        worldInventory: { complete: false },
        decisionCursor: { turnNo: 7, actionIndex: 0, eventOrder: 0 },
        rolloutOptions: {
          continuationPolicy: 'material_baseline',
          horizonPlies: 32,
          maxCandidates: 16,
          maxCells: 4,
          maxTotalBranches: 1024
        }
      };
    }
  });
  const clericHealCandidate = clericResult.ranking.rankedCandidates.find(row => {
    const identity = JSON.parse(row.executionKey);
    return identity[1] === 'Heal' && identity[2] === 'ally-paladin-2';
  });
  assert.ok(clericHealCandidate,
    'the R824 candidate union must retain a native Heal candidate present in only one mechanics world');
  const availableHeal = clericHealCandidate.availabilityByWorld.find(row =>
    row.hypothesisTrace?.[0]?.optionId === 'heal-enabled');
  const excludedHeal = clericHealCandidate.availabilityByWorld.find(row =>
    row.hypothesisTrace?.[0]?.optionId === 'heal-excluded');
  assert.ok(availableHeal);
  assert.ok(excludedHeal);
  assert.equal(availableHeal.status, 'available');
  assert.equal(availableHeal.candidateDisposition.skillStatus, 'available');
  assert.equal(availableHeal.candidateDisposition.candidateOrigin, 'hypothesis_generated_candidate');
  assert.equal(availableHeal.candidateDisposition.candidateDerivedFromHypothesis, true);
  assert.equal(availableHeal.candidateDisposition.targetDisposition.status, 'eligible',
    'Heal target disposition must use the R173-validated living same-side partition, not attack target coverage');
  assert.equal(excludedHeal.status, 'not_available');
  assert.equal(excludedHeal.candidateDisposition.status, 'not_available');
  assert.equal(excludedHeal.candidateDisposition.skillStatus, 'excluded');
  assert.equal(excludedHeal.candidateDisposition.targetDisposition.status, 'not_materialized',
    'an unavailable native action must not borrow the opposing attack target partition');
}

// A same-realm context Proxy can poison the shared built-ins from its
// ownKeys/getOwnPropertyDescriptor trap. The public R824 consumer must fail
// closed before candidate-provider/policy callbacks or per-world coverage can
// observe a result computed under those replaced methods.
{
  let contextProviderCalls = 0;
  let legalActionProviderCalls = 0;
  let policyFactoryCalls = 0;
  let poisonInstalled = false;
  let failure = null;
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalReflectOwnKeys = Reflect.ownKeys;
  const originalDeleteProperty = Reflect.deleteProperty;
  const originalSetPrototypeOf = Object.setPrototypeOf;
  const originalGetPrototypeOf = Object.getPrototypeOf;
  const originalObjectCreate = Object.create;
  const originalArrayPrototypeParent = originalGetPrototypeOf(Array.prototype);
  const originalError = Error;
  const originalArrayIndexZero = originalGetOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayLength = originalGetOwnPropertyDescriptor(Array.prototype, 'length');
  const originalArrayPrototypeOwnKeys = originalReflectOwnKeys(Array.prototype);
  const originalArrayPrototypeDescriptors = new Array(originalArrayPrototypeOwnKeys.length);
  for (let index = 0; index < originalArrayPrototypeOwnKeys.length; index += 1) {
    originalArrayPrototypeDescriptors[index] = originalGetOwnPropertyDescriptor(
      Array.prototype, originalArrayPrototypeOwnKeys[index]
    );
  }
  const originalArrayIteratorPrototype = originalGetPrototypeOf([][Symbol.iterator]());
  const originalMapIteratorPrototype = originalGetPrototypeOf(new Map().entries());
  const originalSetIteratorPrototype = originalGetPrototypeOf(new Set().values());
  const originalIteratorBasePrototype = originalGetPrototypeOf(originalArrayIteratorPrototype);
  const protectedSlots = [
    [Array.prototype, Symbol.iterator],
    [Array.prototype, 'push'],
    [Array.prototype, 'map'],
    [Array.prototype, 'filter'],
    [Array.prototype, 'find'],
    [Array.prototype, 'includes'],
    [Array.prototype, 'some'],
    [Array.prototype, 'every'],
    [originalArrayIteratorPrototype, 'next'],
    [originalMapIteratorPrototype, 'next'],
    [originalSetIteratorPrototype, 'next'],
    [originalIteratorBasePrototype, Symbol.iterator],
    [Map.prototype, 'get'],
    [Map.prototype, 'set'],
    [Map.prototype, 'has'],
    [Set.prototype, 'add'],
    [Set.prototype, 'has'],
    [Date, 'now'],
    [Date.prototype, 'getTime'],
    [Promise.prototype, 'then'],
    [Promise.prototype, 'catch'],
    [Promise.prototype, 'finally'],
    [Promise, 'resolve'],
    [Promise, 'reject'],
    [WeakMap.prototype, 'get'],
    [WeakMap.prototype, 'set'],
    [WeakMap.prototype, 'has'],
    [WeakMap.prototype, 'delete'],
    [WeakSet.prototype, 'add'],
    [WeakSet.prototype, 'has'],
    [WeakSet.prototype, 'delete'],
    [globalThis, 'Date'],
    [globalThis, 'Map'],
    [globalThis, 'Set'],
    [globalThis, 'Number'],
    [globalThis, 'RegExp'],
    [globalThis, 'Promise'],
    [globalThis, 'WeakMap'],
    [globalThis, 'WeakSet'],
    [globalThis, 'structuredClone'],
    [Object, 'getOwnPropertyDescriptor'],
    [Object, 'getOwnPropertyDescriptors'],
    [Object, 'create'],
    [Object, 'defineProperty'],
    [Object.prototype, 'hasOwnProperty'],
    [Reflect, 'ownKeys'],
    [Number, 'isSafeInteger'],
    [Number, 'isFinite'],
    [globalThis, 'Error'],
    [globalThis, 'String'],
    [globalThis, 'TypeError'],
    [globalThis, 'RangeError']
  ];
  const originals = new Array(protectedSlots.length);
  for (let index = 0; index < protectedSlots.length; index += 1) {
    originals[index] = {
      target: protectedSlots[index][0],
      key: protectedSlots[index][1],
      descriptor: originalGetOwnPropertyDescriptor(
        protectedSlots[index][0], protectedSlots[index][1]
      )
    };
  }
  const assertArrayPrototypeRestored = label => {
    const currentOwnKeys = originalReflectOwnKeys(Array.prototype);
    assert.deepEqual(currentOwnKeys, originalArrayPrototypeOwnKeys,
      label + ': Array.prototype own keys must match the pre-poison baseline');
    for (let index = 0; index < originalArrayPrototypeOwnKeys.length; index += 1) {
      const key = originalArrayPrototypeOwnKeys[index];
      assert.deepEqual(originalGetOwnPropertyDescriptor(Array.prototype, key),
        originalArrayPrototypeDescriptors[index],
        label + ': Array.prototype descriptor must be restored for ' + String(key));
    }
  };
  let poisonCalls = 0;
  const installPoison = () => {
    const throwPoison = function () {
      poisonCalls += 1;
      throw new originalError('poisoned same-realm intrinsic must not reach R824 evaluation');
    };
    for (let index = 0; index < originals.length; index += 1) {
      const row = originals[index];
      if (row.key === Symbol.iterator || row.key === 'next' || row.key === 'push' || row.key === 'map'
          || row.key === 'filter' || row.key === 'find' || row.key === 'includes'
          || row.key === 'some' || row.key === 'every'
          || row.key === 'get' || row.key === 'set' || row.key === 'has'
          || row.key === 'add' || row.key === 'delete' || row.key === 'now' || row.key === 'getTime'
          || row.key === 'Date' || row.key === 'Map' || row.key === 'Set'
          || row.key === 'Number' || row.key === 'RegExp'
          || row.key === 'Promise' || row.key === 'WeakMap' || row.key === 'WeakSet'
          || row.key === 'then' || row.key === 'catch' || row.key === 'finally'
          || row.key === 'resolve' || row.key === 'reject' || row.key === 'structuredClone' || row.key === 'getOwnPropertyDescriptor'
          || row.key === 'getOwnPropertyDescriptors' || row.key === 'create'
          || row.key === 'defineProperty' || row.key === 'hasOwnProperty'
          || row.key === 'ownKeys' || row.key === 'isSafeInteger' || row.key === 'isFinite'
          || row.key === 'Error' || row.key === 'TypeError' || row.key === 'RangeError'
          || row.key === 'String') {
        originalDefineProperty(row.target, row.key, {
          configurable: true,
          enumerable: row.descriptor?.enumerable ?? false,
          writable: true,
          value: throwPoison
        });
      }
    }
    originalDefineProperty(Array.prototype, '0', {
      configurable: true,
      enumerable: false,
      get() { throwPoison(); },
      set() { throwPoison(); }
    });
    poisonInstalled = true;
  };
  const restorePoison = () => {
    for (let index = 0; index < originals.length; index += 1) {
      const row = originals[index];
      if (row.descriptor) originalDefineProperty(row.target, row.key, row.descriptor);
      else originalDeleteProperty(row.target, row.key);
    }
    if (originalArrayIndexZero) originalDefineProperty(Array.prototype, '0', originalArrayIndexZero);
    else originalDeleteProperty(Array.prototype, '0');
    // Defining Array.prototype[0] grows this array's length; deleting the
    // accessor does not shrink it, so restore the original descriptor too.
    originalDefineProperty(Array.prototype, 'length', originalArrayLength);
  };
  const context = {
    worlds: [0, 1].map(stateIndex => ({
      worldId: 'r824-intrinsic-guard-world-' + stateIndex,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824/intrinsic-guard/' + stateIndex,
      evidenceSha256: DIGEST(stateIndex === 0 ? 'a' : 'b'),
      scenario: {
        scenarioId: 'r824-intrinsic-guard-scenario-' + stateIndex,
        sourceMatchId: 'r824-intrinsic-guard-match-' + stateIndex,
        sourceMatchStartedAtMs: 100,
        sourceMatchFinalAtMs: 3000,
        scenarioStartedAtMs: 110,
        randomSeed: 82490 + stateIndex,
        initialActorId: actorId,
        initiativeOrder: baseScenario.initiativeOrder.slice(),
        initialStateCluster: 'r824-intrinsic-guard-cluster',
        syntheticOnly: true,
        initialState: structuredClone(baseScenario.initialState)
      }
    })),
    opponentPolicies: [
      {
        id: 'r824-intrinsic-guard-low', version: '1', configSha256: DIGEST('c'),
        createPolicy() { policyFactoryCalls += 1; return lowTargetPolicy.createPolicy(); }
      },
      {
        id: 'r824-intrinsic-guard-high', version: '1', configSha256: DIGEST('d'),
        createPolicy() { policyFactoryCalls += 1; return highTargetPolicy.createPolicy(); }
      }
    ],
    legalActionsProvider(roster, currentActorId) {
      legalActionProviderCalls += 1;
      return standardProvider(roster, currentActorId);
    },
    legalActionProviderIdentity: {
      id: 'r824-intrinsic-guard-provider', version: '1', configSha256: DIGEST('e')
    },
    beliefProviderIdentity: {
      id: 'r824-intrinsic-guard-beliefs', version: '1',
      configSha256: DIGEST('f'), sourceSha256: DIGEST('9')
    },
    worldInventory: { complete: false },
    decisionCursor: { turnNo: 7, actionIndex: 0, eventOrder: 0 },
    rolloutOptions: {
      continuationPolicy: 'material_baseline',
      horizonPlies: 32,
      maxCandidates: 16,
      maxCells: 4,
      maxTotalBranches: 1024
    }
  };
  // The descriptor-throw probe gets its own issuer-created capability
  // before either same-realm poison cycle. The callback must not depend on a
  // prior scorer invocation's internal per-scenario bookkeeping.
  const malformedHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 824,
    turnNo: 4,
    actorId,
    baselineState: baseScenario.initialState,
    sourceCursor: {
      sinceLogId: 100,
      lastLogId: 101,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'mechanics-root-skill-candidate-set',
      rationale: 'A synthetic mechanics alternative changes the controlled root action candidates while preserving the opponent target roster.',
      evidenceRefs: ['fixture://r824/mechanics-candidate-union'],
      options: [
        {
          id: 'power-slash-available',
          assumption: 'The controlled root receives an additional Power Slash candidate against enemy-paladin-3.',
          evidenceClass: 'simulator_assumption',
          patches: []
        },
        {
          id: 'power-slash-unavailable',
          assumption: 'The alternate mechanics world withholds that optional Power Slash candidate while retaining every Slash target.',
          evidenceClass: 'simulator_assumption',
          patches: []
        }
      ]
    }]
  });
  assert.equal(malformedHypothesisSet.scenarios.length, 2);
  assert.equal(malformedHypothesisSet.coverage.truncated, false);
  const hostileContext = new Proxy(context, {
    ownKeys(target) {
      installPoison();
      return originalReflectOwnKeys(target);
    }
  });
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId,
      baselineLegalActions,
      rolloutContextProvider() {
        contextProviderCalls += 1;
        return hostileContext;
      }
    });
  } catch (error) {
    failure = error;
  } finally {
    restorePoison();
  }
  assert.equal(poisonInstalled, true,
    'the public mechanics-world context ownKeys trap must install poisoned intrinsics');
  assert.equal(failure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    'the R824 continuation consumer must reject a context whose descriptor trap changed shared intrinsics');
  assert.equal(contextProviderCalls, 1);
  assert.equal(legalActionProviderCalls, 0,
    'no legal-action candidate provider may run after a hostile context snapshot');
  assert.equal(policyFactoryCalls, 0,
    'no opponent policy factory may run after a hostile context snapshot');
  assert.equal(poisonCalls, 0,
    'no poisoned intrinsic, including a global error constructor, may execute during rejection');
  for (let index = 0; index < originals.length; index += 1) {
    const row = originals[index];
    assert.deepEqual(originalGetOwnPropertyDescriptor(row.target, row.key), row.descriptor,
      'the exact original intrinsic descriptor must be restored for ' + String(row.key));
  }
  assert.deepEqual(originalGetOwnPropertyDescriptor(Array.prototype, 'length'), originalArrayLength,
    'the first poison cycle must restore Array.prototype.length after deleting index zero');
  assertArrayPrototypeRestored('first poison cycle');

  // Iterator prototypes are distinct from Array.prototype and Map/Set
  // prototypes. Poison each next method independently to prove the R824
  // guard catches iterator-prototype mutation before a for-of/spread path can
  // invoke the attacker-controlled next function.
  let iteratorNextPrototypeCount = 0;
  for (let index = 0; index < originals.length; index += 1) {
    if (originals[index].key === 'next') iteratorNextPrototypeCount += 1;
  }
  assert.equal(iteratorNextPrototypeCount, 3,
    'the test must cover Array, Map and Set iterator next prototypes');
  for (let index = 0; index < originals.length; index += 1) {
    const row = originals[index];
    if (row.key !== 'next') continue;
    poisonCalls = 0;
    contextProviderCalls = 0;
    legalActionProviderCalls = 0;
    policyFactoryCalls = 0;
    let iteratorOwnKeysCalls = 0;
    let iteratorPoisonInstalled = false;
    let iteratorFailure = null;
    const iteratorHostileContext = new Proxy(context, {
      ownKeys(target) {
        iteratorOwnKeysCalls += 1;
        originalDefineProperty(row.target, row.key, {
          configurable: true,
          enumerable: row.descriptor?.enumerable ?? false,
          writable: true,
          value() {
            poisonCalls += 1;
            throw new originalError('poisoned iterator next must not reach R824 evaluation');
          }
        });
        iteratorPoisonInstalled = true;
        return originalReflectOwnKeys(target);
      }
    });
    try {
      MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
        hypothesisSet,
        actorId,
        baselineLegalActions,
        rolloutContextProvider() {
          contextProviderCalls += 1;
          return iteratorHostileContext;
        }
      });
    } catch (error) {
      iteratorFailure = error;
    } finally {
      restorePoison();
    }
    assert.equal(iteratorPoisonInstalled, true,
      'the targeted iterator prototype ownKeys trap must install its next poison');
    assert.equal(iteratorOwnKeysCalls, 1,
      'the targeted iterator prototype ownKeys trap must execute exactly once');
    assert.equal(iteratorFailure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
      'R824 must reject an iterator-prototype mutation at the descriptor boundary');
    assert.equal(contextProviderCalls, 1);
    assert.equal(poisonCalls, 0,
      'a poisoned Array/Map/Set iterator next method must never execute');
    assert.equal(legalActionProviderCalls, 0);
    assert.equal(policyFactoryCalls, 0);
    assert.deepEqual(originalGetOwnPropertyDescriptor(row.target, row.key), row.descriptor,
      'the exact iterator next descriptor must be restored after its probe');
    assert.deepEqual(originalGetOwnPropertyDescriptor(Array.prototype, 'length'), originalArrayLength,
      'iterator-prototype probes must leave Array.prototype.length unchanged');
    assertArrayPrototypeRestored('iterator-prototype poison cycle');
  }
  // Global collection/numeric constructor bindings are guarded separately
  // from prototype methods. Poison each binding from the caller ownKeys trap
  // so the integrity check must catch the replacement before new Map/Set,
  // Number validation, or RegExp validation can observe it.
  const guardedGlobalBindingKeys = ['Map', 'Set', 'Number', 'RegExp'];
  for (let probeIndex = 0; probeIndex < guardedGlobalBindingKeys.length; probeIndex += 1) {
    const key = guardedGlobalBindingKeys[probeIndex];
    let row = null;
    for (let index = 0; index < originals.length; index += 1) {
      if (originals[index].target === globalThis && originals[index].key === key) {
        row = originals[index];
        break;
      }
    }
    assert.ok(row && row.descriptor,
      'the global ' + key + ' binding must have an exact pre-poison descriptor');
    poisonCalls = 0;
    contextProviderCalls = 0;
    legalActionProviderCalls = 0;
    policyFactoryCalls = 0;
    let globalOwnKeysCalls = 0;
    let globalFailure = null;
    const globalHostileContext = new Proxy(context, {
      ownKeys(target) {
        globalOwnKeysCalls += 1;
        originalDefineProperty(globalThis, key, {
          configurable: row.descriptor.configurable,
          enumerable: row.descriptor.enumerable,
          writable: true,
          value() {
            poisonCalls += 1;
            throw new originalError('poisoned global ' + key + ' binding must not execute');
          }
        });
        return originalReflectOwnKeys(target);
      }
    });
    try {
      MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
        hypothesisSet,
        actorId,
        baselineLegalActions,
        rolloutContextProvider() {
          contextProviderCalls += 1;
          return globalHostileContext;
        }
      });
    } catch (error) {
      globalFailure = error;
    } finally {
      originalDefineProperty(globalThis, key, row.descriptor);
    }
    assert.equal(globalOwnKeysCalls, 1,
      'the global ' + key + ' poison probe must reach the context ownKeys trap');
    assert.equal(contextProviderCalls, 1,
      'the global ' + key + ' poison probe must reach the rollout context provider');
    assert.equal(globalFailure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
      'R824 must reject a replaced global ' + key + ' binding before using it');
    assert.equal(poisonCalls, 0,
      'the poisoned global ' + key + ' binding must not execute');
    assert.equal(legalActionProviderCalls, 0);
    assert.equal(policyFactoryCalls, 0);
    assert.deepEqual(originalGetOwnPropertyDescriptor(globalThis, key), row.descriptor,
      'the global ' + key + ' descriptor must be restored exactly');
  }

  // The Proxy may also make the descriptor operation itself throw after
  // poisoning globals. Its catch path must revalidate before inspecting or
  // constructing an exception through the page's modified constructors.
  poisonCalls = 0;
  poisonInstalled = false;
  contextProviderCalls = 0;
  let malformedFailure = null;
  let malformedOwnKeysCalls = 0;
  let malformedInstallPoisonCalls = 0;
  let malformedInstallPoisonCompleted = 0;
  let malformedInstallPoisonFailure = null;
  let malformedDescriptorTrapCalls = 0;
  const malformedContextInput = {
    ...context,
    decisionCursor: { ...context.decisionCursor, turnNo: 4 }
  };
  assert.equal(malformedContextInput.decisionCursor.turnNo, 4,
    'the malformed context must bind the same response turn as its trusted hypothesis set');
  const malformedContext = new Proxy(malformedContextInput, {
    ownKeys(target) {
      malformedOwnKeysCalls += 1;
      malformedInstallPoisonCalls += 1;
      try {
        installPoison();
        malformedInstallPoisonCompleted += 1;
      } catch (error) {
        malformedInstallPoisonFailure = error;
        throw error;
      }
      return originalReflectOwnKeys(target);
    },
    getOwnPropertyDescriptor() {
      malformedDescriptorTrapCalls += 1;
      throw new originalError('the caller descriptor trap failed after poisoning globals');
    }
  });
  // Reuse the distinct issuer-created set prepared before either poison cycle.
  assert.ok(malformedHypothesisSet,
    'the second malformed-context probe requires its pre-issued trusted hypothesis set');
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet: malformedHypothesisSet,
      actorId,
      baselineLegalActions,
      rolloutContextProvider() {
        contextProviderCalls += 1;
        return malformedContext;
      }
    });
  } catch (error) {
    malformedFailure = error;
  } finally {
    restorePoison();
  }
  assert.equal(malformedFailure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    'malformed-context failure must report the fatal integrity sentinel before provider reachability is interpreted; received: '
      + JSON.stringify({
        name: malformedFailure?.name ?? null,
        code: malformedFailure?.code ?? null,
        message: malformedFailure?.message ?? null,
        hypothesisSetId: malformedHypothesisSet.hypothesisSetId,
        scenarioCount: malformedHypothesisSet.scenarios.length,
        coverage: malformedHypothesisSet.coverage
      }));
  assert.equal(malformedOwnKeysCalls, 1,
    'the malformed context ownKeys trap must be entered exactly once; observed: '
      + JSON.stringify({
        providerCalls: contextProviderCalls,
        ownKeysCalls: malformedOwnKeysCalls,
        descriptorTrapCalls: malformedDescriptorTrapCalls,
        installerCalls: malformedInstallPoisonCalls,
        installerCompleted: malformedInstallPoisonCompleted,
        installerFailure: malformedInstallPoisonFailure?.message ?? null,
        fatalName: malformedFailure?.name ?? null,
        fatalCode: malformedFailure?.code ?? null,
        fatalMessage: malformedFailure?.message ?? null
      }));
  assert.equal(contextProviderCalls, 1,
    'the separately issued trusted two-world set must reach its rollout context provider exactly once');
  assert.equal(malformedInstallPoisonCalls, 1,
    'the malformed context trap must attempt intrinsic poisoning exactly once');
  assert.equal(malformedInstallPoisonCompleted, 1,
    'intrinsic poisoning must complete before descriptor access throws');
  assert.equal(malformedInstallPoisonFailure, null,
    'intrinsic poisoning must not abort before its completion flag is set');
  assert.equal(poisonInstalled, true,
    'the caller ownKeys trap must poison intrinsics before the descriptor trap throws');
  assert.equal(malformedDescriptorTrapCalls, 1,
    'the descriptor trap must throw inside the guarded own-data snapshot');
  assert.equal(malformedFailure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    'the descriptor-read catch path must revalidate before returning its own TypeError');
  assert.equal(poisonCalls, 0,
    'the descriptor-read catch path must not invoke a poisoned String or error constructor');
  assert.equal(contextProviderCalls, 1);
  assert.equal(legalActionProviderCalls, 0);
  assert.equal(policyFactoryCalls, 0);
  for (let index = 0; index < originals.length; index += 1) {
    const row = originals[index];
    assert.deepEqual(originalGetOwnPropertyDescriptor(row.target, row.key), row.descriptor,
      'the malformed Proxy path must restore the exact intrinsic descriptor for ' + String(row.key));
  }
  assertArrayPrototypeRestored('malformed descriptor-trap poison cycle');
  assert.deepEqual(originalGetOwnPropertyDescriptor(Array.prototype, '0'), originalArrayIndexZero,
    'the malformed Proxy path must restore the inherited numeric Array descriptor exactly');

  // Prototype links are part of the intrinsic boundary too: a Proxy trap can
  // change [[Prototype]] without changing any own property descriptor.
  poisonCalls = 0;
  contextProviderCalls = 0;
  legalActionProviderCalls = 0;
  policyFactoryCalls = 0;
  let prototypeMutationInstalled = false;
  let prototypeFailure = null;
  const inheritedPoisonParent = originalObjectCreate(null);
  const prototypeMutationContext = new Proxy(context, {
    ownKeys(target) {
      originalSetPrototypeOf(Array.prototype, inheritedPoisonParent);
      prototypeMutationInstalled = true;
      return originalReflectOwnKeys(target);
    }
  });
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId,
      baselineLegalActions,
      rolloutContextProvider() {
        contextProviderCalls += 1;
        return prototypeMutationContext;
      }
    });
  } catch (error) {
    prototypeFailure = error;
  } finally {
    originalSetPrototypeOf(Array.prototype, originalArrayPrototypeParent);
  }
  assert.equal(prototypeFailure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    'the R824 guard must reject prototype-chain changes even when all own descriptors are intact; received: '
      + JSON.stringify({
        name: prototypeFailure?.name ?? null,
        code: prototypeFailure?.code ?? null,
        message: prototypeFailure?.message ?? null,
        providerCalls: contextProviderCalls,
        trapInstalled: prototypeMutationInstalled
      }));
  assert.equal(contextProviderCalls, 1,
    'the prototype-mutation probe must reach its caller-owned context Proxy');
  assert.equal(prototypeMutationInstalled, true,
    'the Proxy trap must change Array.prototype [[Prototype]] before returning descriptors');
  assert.equal(contextProviderCalls, 1);
  assert.equal(legalActionProviderCalls, 0,
    'no legal-action provider may run after a built-in prototype-chain mutation');
  assert.equal(policyFactoryCalls, 0,
    'no policy factory may run after a built-in prototype-chain mutation');
  assert.equal(originalGetPrototypeOf(Array.prototype), originalArrayPrototypeParent,
    'the test must restore the exact original Array.prototype parent');
}



// The public callback guards must also detach callback results. These tests
// return lazy Proxies whose ownKeys trap poisons a shared intrinsic only when
// downstream code inspects the returned object. The consumer must materialize
// each result itself and reject before R173/Ensemble can consume it.
function makeR824IntrinsicGuardContext(overrides = {}) {
  return {
    worlds: [0, 1].map(stateIndex => ({
      worldId: 'r824-return-guard-world-' + stateIndex,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824/return-guard/' + stateIndex,
      evidenceSha256: DIGEST(stateIndex === 0 ? 'a' : 'b'),
      scenario: {
        scenarioId: 'r824-return-guard-scenario-' + stateIndex,
        sourceMatchId: 'r824-return-guard-match-' + stateIndex,
        sourceMatchStartedAtMs: 100,
        sourceMatchFinalAtMs: 3000,
        scenarioStartedAtMs: 110,
        randomSeed: 82491 + stateIndex,
        initialActorId: actorId,
        initiativeOrder: baseScenario.initiativeOrder.slice(),
        initialStateCluster: 'r824-return-guard-cluster',
        syntheticOnly: true,
        initialState: structuredClone(baseScenario.initialState)
      },
      // Exercise a dense primitive leaf set; integrity sweeps should scale
      // with object/Proxy boundaries, not with this array's 4,096 scalar slots.
      snapshotStressValues: Array.from({ length: 4096 }, (_, valueIndex) => valueIndex)
    })),
    opponentPolicies: overrides.opponentPolicies ?? [lowTargetPolicy, highTargetPolicy],
    legalActionsProvider: overrides.legalActionsProvider ?? standardProvider,
    legalActionProviderIdentity: {
      id: 'r824-return-guard-provider', version: '1', configSha256: DIGEST('e')
    },
    beliefProviderIdentity: {
      id: 'r824-return-guard-beliefs', version: '1',
      configSha256: DIGEST('f'), sourceSha256: DIGEST('9')
    },
    worldInventory: { complete: false },
    decisionCursor: { turnNo: 7, actionIndex: 0, eventOrder: 0 },
    rolloutOptions: {
      continuationPolicy: 'material_baseline',
      horizonPlies: 32,
      maxCandidates: 16,
      maxCells: 4,
      maxTotalBranches: 1024,
      ...(overrides.rolloutOptions ?? {})
    }
  };
}

// R244 Frostfire knownness is observational provenance, not part of the
// controlled-side Engine state. Hypothesis snapshotting may safely normalize a
// contradictory simulator/source sidecar to uninspectable; that metadata delta
// must not hide a real same-side gameplay-state mutation such as HP.
{
  const metadataOnlyContext = makeR824IntrinsicGuardContext();
  const controlled = metadataOnlyContext.worlds[1].scenario.initialState.find(
    unit => String(unit.id) === actorId
  );
  controlled.frostfireEffectsFieldState = 'uninspectable';
  const metadataOnlyResult = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet,
    actorId,
    baselineLegalActions,
    rolloutContextProvider() { return metadataOnlyContext; }
  });
  assert.equal(metadataOnlyResult.schema, MechanicsR824.RESULT_SCHEMA,
    'a Frostfire provenance-only sidecar difference must not change controlled-side Engine state identity');
}

{
  const changedGameStateContext = makeR824IntrinsicGuardContext();
  const controlled = changedGameStateContext.worlds[1].scenario.initialState.find(
    unit => String(unit.id) === actorId
  );
  controlled.hp -= 1;
  assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet,
    actorId,
    baselineLegalActions,
    rolloutContextProvider() { return changedGameStateContext; }
  }), error => error && error.code === 'STRATEGIC_R824_CONTROLLED_SIDE_STATE_MISMATCH',
  'a real controlled-side HP change must still be rejected after provenance fields are excluded');
}

function runR824LazyProxyPoisonCase(buildContext, label, propertyKey = 'includes') {
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalReflectOwnKeys = Reflect.ownKeys;
  const originalError = Error;
  const originalMethodDescriptor = originalGetOwnPropertyDescriptor(Array.prototype, propertyKey);
  let poisonInstalled = false;
  let poisonCalls = 0;
  let failure = null;
  const methodLabel = typeof propertyKey === 'symbol' ? 'Symbol.iterator' : String(propertyKey);
  const makeLazyPoisonProxy = value => new Proxy(value, {
    ownKeys(target) {
      if (!poisonInstalled) {
        originalDefineProperty(Array.prototype, propertyKey, {
          configurable: originalMethodDescriptor.configurable,
          enumerable: originalMethodDescriptor.enumerable,
          writable: originalMethodDescriptor.writable,
          value() {
            poisonCalls += 1;
            throw new originalError('lazy R824 result Proxy escaped its guarded snapshot boundary');
          }
        });
        poisonInstalled = true;
      }
      return originalReflectOwnKeys(target);
    }
  });
  try {
    const context = buildContext(makeLazyPoisonProxy);
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId,
      baselineLegalActions,
      rolloutContextProvider() { return context; }
    });
  } catch (error) {
    failure = error;
  } finally {
    if (poisonInstalled) {
      originalDefineProperty(Array.prototype, propertyKey, originalMethodDescriptor);
    }
  }
  assert.equal(poisonInstalled, true, label + ' must exercise a lazy returned-object ownKeys trap');
  assert.equal(failure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    label + ' must fail closed before using a replaced Array intrinsic');
  assert.equal(poisonCalls, 0, label + ' must not invoke the poisoned Array intrinsic');
  assert.deepEqual(
    originalGetOwnPropertyDescriptor(Array.prototype, propertyKey),
    originalMethodDescriptor,
    label + ' must leave the caller intrinsic descriptor exactly restored'
  );
}

{
  let providerCalls = 0;
  let policyFactoryCalls = 0;
  runR824LazyProxyPoisonCase(makeLazyPoisonProxy => {
    const guardedPolicies = [
      {
        id: lowTargetPolicy.id,
        version: lowTargetPolicy.version,
        configSha256: lowTargetPolicy.configSha256,
        createPolicy() {
          policyFactoryCalls += 1;
          return lowTargetPolicy.createPolicy();
        }
      },
      highTargetPolicy
    ];
    return makeR824IntrinsicGuardContext({
      opponentPolicies: guardedPolicies,
      legalActionsProvider(roster, currentActorId) {
        providerCalls += 1;
        return makeLazyPoisonProxy(standardProvider(roster, currentActorId));
      }
    });
  }, 'R824 legalActionsProvider result');
  assert.equal(providerCalls, 1);
  assert.equal(policyFactoryCalls, 0,
    'policy factories must not run after a poisoned provider result snapshot');
}

// Exercise every mutable Array method called by the maintained consumer.
// A caller Proxy may poison any of these while exposing its descriptor set;
// the guard must reject before the poisoned method or iterator is invoked.
{
  const methodKeys = [
    'includes', 'some', 'every', 'filter', 'map', 'push', Symbol.iterator
  ];
  for (let index = 0; index < methodKeys.length; index += 1) {
    const propertyKey = methodKeys[index];
    let providerCalls = 0;
    const methodLabel = typeof propertyKey === 'symbol' ? 'Symbol.iterator' : propertyKey;
    runR824LazyProxyPoisonCase(makeLazyPoisonProxy =>
      makeR824IntrinsicGuardContext({
        legalActionsProvider(roster, currentActorId) {
          providerCalls += 1;
          return makeLazyPoisonProxy(standardProvider(roster, currentActorId));
        }
      }), 'R824 Array.prototype.' + methodLabel, propertyKey);
    assert.equal(providerCalls, 1,
      'the poisoned method case must enter the guarded legal-action provider exactly once');
  }
}

// Cover the three independent public ingress points: the context record,
// the worlds array, and the provider's recursive result snapshot. The first
// two are checked before normalizeContext can traverse their returned data.
{
  runR824LazyProxyPoisonCase(makeLazyPoisonProxy =>
    makeLazyPoisonProxy(makeR824IntrinsicGuardContext()),
  'R824 ownDataRecord context boundary', Symbol.iterator);
  runR824LazyProxyPoisonCase(makeLazyPoisonProxy => {
    const context = makeR824IntrinsicGuardContext();
    context.worlds = makeLazyPoisonProxy(context.worlds);
    return context;
  }, 'R824 denseArray worlds boundary', 'map');
}

{
  let factoryCalls = 0;
  let selectionCalls = 0;
  runR824LazyProxyPoisonCase(makeLazyPoisonProxy => {
    const guardedPolicy = {
      id: lowTargetPolicy.id,
      version: lowTargetPolicy.version,
      configSha256: lowTargetPolicy.configSha256,
      createPolicy() {
        factoryCalls += 1;
        const base = lowTargetPolicy.createPolicy();
        return makeLazyPoisonProxy({
          id: base.id,
          version: base.version,
          configSha256: base.configSha256,
          selectAction(input) {
            selectionCalls += 1;
            return base.selectAction(input);
          },
          snapshotState: base.snapshotState,
          restoreState: base.restoreState,
          describe: base.describe
        });
      }
    };
    return makeR824IntrinsicGuardContext({
      opponentPolicies: [guardedPolicy, highTargetPolicy]
    });
  }, 'R824 opponent policy instance');
  assert.equal(factoryCalls, 1);
  assert.equal(selectionCalls, 0,
    'an untrusted lazy policy instance must be detached before policy selection');
}

{
  let continuationFactoryCalls = 0;
  let continuationSelectionCalls = 0;
  runR824LazyProxyPoisonCase(makeLazyPoisonProxy => {
    const guardedContinuationPolicy = {
      id: lowTargetPolicy.id,
      version: lowTargetPolicy.version,
      configSha256: lowTargetPolicy.configSha256,
      createPolicy() {
        continuationFactoryCalls += 1;
        const base = lowTargetPolicy.createPolicy();
        return makeLazyPoisonProxy({
          id: base.id,
          version: base.version,
          configSha256: base.configSha256,
          selectAction(input) {
            continuationSelectionCalls += 1;
            return base.selectAction(input);
          },
          snapshotState: base.snapshotState,
          restoreState: base.restoreState,
          describe: base.describe
        });
      }
    };
    return makeR824IntrinsicGuardContext({
      rolloutOptions: {
        continuationPolicy: 'actor_observable_policy',
        actorObservableContinuationPolicy: guardedContinuationPolicy
      }
    });
  }, 'R824 actor-observable continuation policy instance');
  assert.equal(continuationFactoryCalls, 1);
  assert.equal(continuationSelectionCalls, 0,
    'an untrusted lazy continuation-policy instance must be detached before selection');
}

// Safe lazy Proxies must be detached without invoking their getters. The
// dense primitive payload also exercises the bounded traversal without a
// full intrinsic scan per leaf.
{
  let providerGetCalls = 0;
  let policyGetCalls = 0;
  let selectionCalls = 0;
  let densePayloadAttached = false;
  const base = lowTargetPolicy.createPolicy();
  const safePolicy = {
    id: base.id,
    version: base.version,
    configSha256: base.configSha256,
    engineActorRef: 'r824-test-hybrid-engine-ref',
    rosterSize: 4,
    selectAction(input) {
      selectionCalls += 1;
      assert.equal(this.id, base.id,
        'the detached policy wrapper must preserve its own identity as method receiver');
      assert.equal(this.engineActorRef, 'r824-test-hybrid-engine-ref',
        'the detached policy wrapper must preserve R377 hybrid actor identity');
      assert.equal(this.rosterSize, 4,
        'the detached policy wrapper must preserve R377 hybrid roster size');
      return base.selectAction(input);
    },
    snapshotState: base.snapshotState,
    restoreState: base.restoreState,
    describe: base.describe
  };
  const context = makeR824IntrinsicGuardContext({
    opponentPolicies: [
      {
        id: base.id,
        version: base.version,
        configSha256: base.configSha256,
        createPolicy() {
          return new Proxy(safePolicy, {
            get() {
              policyGetCalls += 1;
              throw new Error('detachment must not read through the source policy Proxy');
            }
          });
        }
      },
      highTargetPolicy
    ],
    legalActionsProvider(roster, currentActorId) {
      const actionSet = standardProvider(roster, currentActorId);
      const result = densePayloadAttached
        ? actionSet
        : {
          ...actionSet,
          densePrimitiveProbe: Array.from({ length: 4096 }, (_, index) => index)
        };
      densePayloadAttached = true;
      return new Proxy(result, {
        get() {
          providerGetCalls += 1;
          throw new Error('detachment must not read through the source provider Proxy');
        }
      });
    },
    rolloutOptions: {
      horizonPlies: 2,
      maxCandidates: 16,
      maxCells: 4,
      maxTotalBranches: 128
    }
  });
  const result = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet,
    actorId,
    baselineLegalActions,
    rolloutContextProvider() { return context; }
  });
  assert.ok(result, 'safe provider and policy Proxies must be usable after detachment');
  assert.equal(densePayloadAttached, true,
    'the R824 provider snapshot must traverse the dense primitive fixture');
  assert.equal(providerGetCalls, 0,
    'provider output detachment must use own-data descriptors, not Proxy getters');
  assert.equal(policyGetCalls, 0,
    'policy-instance detachment must use own-data descriptors, not Proxy getters');
  assert.ok(selectionCalls > 0,
    'the detached policy must still be invoked for eligible response-policy cells');
}

// Policy selection is also a caller callback boundary. Its contract is a
// primitive candidate handle; never let a lazy Proxy escape to Ensemble's
// subsequent thenable check.
{
  const base = lowTargetPolicy.createPolicy();
  let selectionCalls = 0;
  let thenGetCalls = 0;
  let failure = null;
  const descriptor = {
    id: base.id,
    version: base.version,
    configSha256: base.configSha256,
    createPolicy() {
      return {
        id: base.id,
        version: base.version,
        configSha256: base.configSha256,
        selectAction(input) {
          selectionCalls += 1;
          base.selectAction(input);
          return new Proxy({}, {
            get(_target, key) {
              if (key === 'then') thenGetCalls += 1;
              return function hostileThen() {};
            }
          });
        }
      };
    }
  };
  const context = makeR824IntrinsicGuardContext({
    opponentPolicies: [descriptor, highTargetPolicy],
    rolloutOptions: {
      horizonPlies: 2,
      maxCandidates: 16,
      maxCells: 4,
      maxTotalBranches: 128,
      enableCellResultCache: false
    }
  });
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId,
      baselineLegalActions,
      rolloutContextProvider() { return context; }
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(selectionCalls > 0,
    'the hostile policy selection callback must be reached');
  assert.equal(failure?.code, 'R824_POLICY_SELECTION_RESULT_INVALID',
    'the public consumer must reject non-string policy results inside the callback wrapper');
  assert.equal(thenGetCalls, 0,
    'no downstream consumer may dereference a Proxy selection result');
}



// A caller cannot spoof the public consumer's private validation
// disposition by throwing an Error with the same visible code.
{
  const base = lowTargetPolicy.createPolicy();
  // Use a distinct identity from the immediately preceding hostile-policy
  // case so an Ensemble result cache cannot skip this callback and turn the
  // assertion into a test of cache reuse rather than error normalization.
  const lookalikePolicy = {
    id: base.id + '-caller-error-canary',
    version: base.version,
    configSha256: 'e'.repeat(64)
  };
  let selectionCalls = 0;
  let failure = null;
  const descriptor = {
    ...lookalikePolicy,
    createPolicy() {
      return {
        ...lookalikePolicy,
        selectAction() {
          selectionCalls += 1;
          const error = new Error('caller supplied a lookalike policy error');
          error.code = 'R824_POLICY_SELECTION_RESULT_INVALID';
          throw error;
        }
      };
    }
  };
  const context = makeR824IntrinsicGuardContext({
    opponentPolicies: [descriptor, highTargetPolicy],
    rolloutOptions: {
      horizonPlies: 2,
      maxCandidates: 16,
      maxCells: 4,
      maxTotalBranches: 128
    }
  });
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId,
      baselineLegalActions,
      rolloutContextProvider() { return context; }
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(selectionCalls > 0,
    'the caller-thrown lookalike policy callback must be reached');
  assert.ok(failure,
    'the public consumer must propagate a typed callback failure; got no error');
  assert.equal(failure?.code, 'R824_CALLER_CALLBACK_FAILED',
    'a caller-thrown lookalike code must be normalized to the generic callback failure, not the private policy-result disposition: '
      + JSON.stringify({ name: failure?.name, message: failure?.message, code: failure?.code }));
}

// The baseline candidate list is caller-owned too. A shallow array copy still
// leaves action objects and nested fields live: LiveHypothesis clones those
// objects and can invoke getters before R824 reaches its context callback.
// Snapshot them at this public boundary, and reject object-to-string actor IDs
// rather than running a caller-controlled coercion hook.
{
  const accessorAction = structuredClone(baselineLegalActions[0]);
  let baselineAccessorCalls = 0;
  Object.defineProperty(accessorAction, 'actorId', {
    enumerable: true,
    configurable: true,
    get() {
      baselineAccessorCalls += 1;
      return actorId;
    }
  });
  let contextProviderCalls = 0;
  let failure = null;
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId,
      baselineLegalActions: [accessorAction],
      rolloutContextProvider() {
        contextProviderCalls += 1;
        return createRolloutContextProvider()({ initialState: baseScenario.initialState,
          scenario: { scenarioId: 'baseline-accessor', hypothesisTrace: [] }, worldIndex: 0 });
      }
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure instanceof TypeError,
    'baseline candidate accessors must be rejected before LiveHypothesis consumes the action');
  assert.match(failure.message, /baselineLegalActions\[0\]\.actorId/);
  assert.equal(baselineAccessorCalls, 0,
    'baseline candidate detachment must not execute caller-owned getters');
  assert.equal(contextProviderCalls, 0,
    'an invalid baseline candidate must be rejected before mechanics-world callbacks');
}

{
  let coercionCalls = 0;
  let contextProviderCalls = 0;
  let failure = null;
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId: {
        toString() {
          coercionCalls += 1;
          return actorId;
        }
      },
      rolloutContextProvider() {
        contextProviderCalls += 1;
        return null;
      }
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure instanceof TypeError,
    'actorId must be a primitive string at the public R824 boundary');
  assert.match(failure.message, /actor ID string/);
  assert.equal(coercionCalls, 0,
    'R824 must not run caller-controlled actorId coercion');
  assert.equal(contextProviderCalls, 0,
    'invalid actor identity must be rejected before mechanics-world callbacks');
}



// A callback that mutates a shared intrinsic and then throws must not bypass
// the R824 post-callback integrity check. Verify each external callback
// boundary (mechanics context, legal-action provider, policy factory and
// policy selection) fails with the captured integrity error before another
// callback or downstream consumer can observe the poisoned prototype.
function runR824ThrowAfterPoisonCase(buildContext, label) {
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalError = Error;
  const originalIncludes = originalGetOwnPropertyDescriptor(Array.prototype, 'includes');
  let poisonInstalled = false;
  let poisonCalls = 0;
  let callbackCalls = 0;
  let failure = null;
  const poisonThenThrow = () => {
    originalDefineProperty(Array.prototype, 'includes', {
      configurable: originalIncludes.configurable,
      enumerable: originalIncludes.enumerable,
      writable: true,
      value() {
        poisonCalls += 1;
        throw new originalError('poisoned includes must not be reached after callback failure');
      }
    });
    poisonInstalled = true;
    throw new originalError(label + ' deliberately threw after poisoning');
  };
  try {
    const context = buildContext(poisonThenThrow, () => { callbackCalls += 1; });
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId,
      baselineLegalActions,
      rolloutContextProvider: context
    });
  } catch (error) {
    failure = error;
  } finally {
    if (poisonInstalled) originalDefineProperty(Array.prototype, 'includes', originalIncludes);
  }
  assert.equal(poisonInstalled, true, label + ' must poison an intrinsic before throwing');
  assert.equal(failure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    label + ' must be replaced by the fail-closed intrinsic-integrity error');
  assert.equal(poisonCalls, 0, label + ' must not invoke the poisoned intrinsic');
  assert.equal(callbackCalls, 1, label + ' must run exactly once');
  assert.deepEqual(
    originalGetOwnPropertyDescriptor(Array.prototype, 'includes'),
    originalIncludes,
    label + ' must leave the caller intrinsic descriptor exactly restored by the test'
  );
}

{
  runR824ThrowAfterPoisonCase((poisonThenThrow, markCalled) => {
    return function rolloutContextProvider() {
      markCalled();
      return poisonThenThrow();
    };
  }, 'R824 rolloutContextProvider throw path');
}

{
  const baseContext = makeR824IntrinsicGuardContext();
  runR824ThrowAfterPoisonCase((poisonThenThrow, markCalled) => {
    return function rolloutContextProvider() {
      markCalled();
      return {
        ...baseContext,
        legalActionsProvider() {
          return poisonThenThrow();
        }
      };
    };
  }, 'R824 legalActionsProvider throw path');
}

{
  runR824ThrowAfterPoisonCase((poisonThenThrow, markCalled) => {
    const base = lowTargetPolicy.createPolicy();
    const context = makeR824IntrinsicGuardContext({
      opponentPolicies: [{
        id: base.id,
        version: base.version,
        configSha256: base.configSha256,
        createPolicy() {
          markCalled();
          return poisonThenThrow();
        }
      }, highTargetPolicy]
    });
    return function rolloutContextProvider() { return context; };
  }, 'R824 createPolicy throw path');
}

{
  runR824ThrowAfterPoisonCase((poisonThenThrow, markCalled) => {
    const base = lowTargetPolicy.createPolicy();
    const context = makeR824IntrinsicGuardContext({
      opponentPolicies: [{
        id: base.id,
        version: base.version,
        configSha256: base.configSha256,
        createPolicy() {
          return {
            id: base.id,
            version: base.version,
            configSha256: base.configSha256,
            selectAction() {
              markCalled();
              return poisonThenThrow();
            }
          };
        }
      }, highTargetPolicy]
    });
    return function rolloutContextProvider() { return context; };
  }, 'R824 selectAction throw path');
}

// The context callback is a property of the normalized public input. Its
// receiver is the detached, allowlisted own-data options record, not the
// caller's mutable input object.
{
  let observedReceiver = null;
  const originalInput = {
    hypothesisSet,
    actorId,
    baselineLegalActions,
    rolloutContextProvider() {
      observedReceiver = this;
      return null;
    }
  };
  let failure = null;
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies(originalInput);
  } catch (error) {
    failure = error;
  }
  assert.ok(failure instanceof TypeError,
    'the receiver probe returns an invalid context after capturing this');
  assert.ok(observedReceiver && observedReceiver !== originalInput,
    'the callback receiver must be the detached options snapshot');
  assert.equal(Object.getPrototypeOf(observedReceiver), null,
    'the callback receiver must not inherit caller-controlled configuration');
  assert.equal(observedReceiver.actorId, actorId);
  assert.equal(observedReceiver.hypothesisSet, hypothesisSet);
  assert.equal(observedReceiver.baselineLegalActions, baselineLegalActions);
  assert.equal(typeof observedReceiver.rolloutContextProvider, 'function');
  assert.deepEqual(Object.keys(observedReceiver).sort(),
    ['actorId', 'baselineLegalActions', 'hypothesisSet', 'rolloutContextProvider'].sort());
}

// Thrown values are normalized through own data descriptors. A Proxy get trap
// must not run when downstream Engine code reads the normalized error.
{
  let propertyGetCalls = 0;
  let descriptorTrapCalls = 0;
  const thrown = new Proxy({
    message: 'safe callback failure',
    code: 'TEST_R824_CALLER_FAILURE'
  }, {
    get() {
      propertyGetCalls += 1;
      throw new Error('thrown-error get trap must not be used');
    },
    getOwnPropertyDescriptor(target, key) {
      descriptorTrapCalls += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let failure = null;
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId,
      baselineLegalActions,
      rolloutContextProvider() { throw thrown; }
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure instanceof Error,
    'a caller-thrown Proxy must be converted to a captured Error instance');
  assert.equal(failure.code, 'TEST_R824_CALLER_FAILURE',
    'safe own-data callback error codes must remain available to diagnostics');
  assert.equal(failure.message, 'safe callback failure');
  assert.equal(propertyGetCalls, 0,
    'downstream catch blocks must never invoke a caller-thrown Proxy get trap');
  assert.ok(descriptorTrapCalls >= 2,
    'the normalizer should inspect only the message and code own descriptors');
}

// The reserved integrity error code cannot be forged by a callback exception.
// If inspecting the thrown Proxy itself poisons an intrinsic, the guard wins.
{
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalIncludes = originalGetOwnPropertyDescriptor(Array.prototype, 'includes');
  let poisonInstalled = false;
  let failure = null;
  const thrown = new Proxy({
    message: 'forged integrity error',
    code: 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED'
  }, {
    getOwnPropertyDescriptor(target, key) {
      if (!poisonInstalled) {
        originalDefineProperty(Array.prototype, 'includes', {
          configurable: originalIncludes.configurable,
          enumerable: originalIncludes.enumerable,
          writable: true,
          value() { throw new Error('poisoned includes must not be reached'); }
        });
        poisonInstalled = true;
      }
      return originalGetOwnPropertyDescriptor(target, key);
    }
  });
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId,
      baselineLegalActions,
      rolloutContextProvider() { throw thrown; }
    });
  } catch (error) {
    failure = error;
  } finally {
    if (poisonInstalled) {
      originalDefineProperty(Array.prototype, 'includes', originalIncludes);
    }
  }
  assert.equal(poisonInstalled, true,
    'the thrown Proxy must poison an intrinsic while its error descriptors are inspected');
  assert.equal(failure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    'the integrity guard must supersede caller-provided exception codes');
  assert.deepEqual(originalGetOwnPropertyDescriptor(Array.prototype, 'includes'), originalIncludes,
    'the malicious descriptor test must restore the exact Array.prototype.includes descriptor');
}

// Continuation receipt construction must propagate an intrinsic-integrity
// failure from a later-turn legal-action callback instead of recording it as
// an ordinary unavailable continuation.
{
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalIncludes = originalGetOwnPropertyDescriptor(Array.prototype, 'includes');
  let rootProviderCalls = 0;
  let continuationProviderCalls = 0;
  let poisonCalls = 0;
  let poisonInstalled = false;
  let failure = null;
  const context = makeR824IntrinsicGuardContext({
    legalActionsProvider(roster, currentActorId, request) {
      if (request?.phase === 'r824_candidate_continuation_pre_action') {
        continuationProviderCalls += 1;
        originalDefineProperty(Array.prototype, 'includes', {
          configurable: originalIncludes.configurable,
          enumerable: originalIncludes.enumerable,
          writable: true,
          value() {
            poisonCalls += 1;
            throw new Error('poisoned continuation includes must not execute');
          }
        });
        poisonInstalled = true;
        throw new Error('continuation provider failed after poisoning a shared intrinsic');
      }
      rootProviderCalls += 1;
      return standardProvider(roster, currentActorId);
    }
  });
  try {
    MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
      hypothesisSet,
      actorId,
      baselineLegalActions,
      rolloutContextProvider() { return context; }
    });
  } catch (error) {
    failure = error;
  } finally {
    if (poisonInstalled) {
      originalDefineProperty(Array.prototype, 'includes', originalIncludes);
    }
  }
  assert.ok(rootProviderCalls > 0,
    'the root action provider must succeed before the continuation callback is exercised');
  assert.ok(continuationProviderCalls > 0,
    'at least one multi-turn receipt must request later-turn legal actions');
  assert.equal(poisonInstalled, true,
    'the later-turn provider must poison Array.prototype.includes');
  assert.equal(failure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    'continuation receipt construction must rethrow the R824 integrity failure');
  assert.equal(poisonCalls, 0,
    'continuation error handling must not invoke the poisoned intrinsic');
  assert.deepEqual(originalGetOwnPropertyDescriptor(Array.prototype, 'includes'), originalIncludes,
    'the continuation poison regression must restore the exact original descriptor');
}

// Stateful policy restoration is a synchronous callback too. Returning a
// Promise must not escape through the Engine's restoreState hook, where it
// would otherwise be ignored while its async continuation can still run.
{
  const base = lowTargetPolicy.createPolicy();
  let restoreCalls = 0;
  let selectionCalls = 0;
  const context = makeR824IntrinsicGuardContext({
    opponentPolicies: [{
      id: base.id,
      version: base.version,
      configSha256: base.configSha256,
      createPolicy() {
        return {
          id: base.id,
          version: base.version,
          configSha256: base.configSha256,
          selectAction(input) {
            selectionCalls += 1;
            return base.selectAction(input);
          },
          snapshotState() {
            return base.snapshotState();
          },
          restoreState(snapshot) {
            restoreCalls += 1;
            base.restoreState(snapshot);
            return Promise.resolve({ restored: true });
          }
        };
      }
    }, highTargetPolicy]
  });
  const result = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet,
    actorId,
    baselineLegalActions,
    rolloutContextProvider() { return context; }
  });
  assert.ok(result && Array.isArray(result.worldPolicyEvaluations),
    'the public result must retain per-world matrix diagnostics');
  assert.ok(restoreCalls > 0,
    'the Engine must exercise the custom stateful policy restore callback');
  assert.equal(selectionCalls, 0,
    'the policy must not proceed to selection after an asynchronous restore result');
  assert.ok(result.worldPolicyEvaluations.some(row =>
    row.status === 'incomplete' || row.matrix?.gridComplete === false),
  'the asynchronous restore result must fail the affected policy matrix closed');
}



// The public R824 consumer must carry the maintained paired Chaos
// Eruption/Recovery lifecycle providers through root preflight and every
// opponent-policy cell. This verifies real owner-start lifecycle execution,
// evidence validation, exact provider identity and complete continuations.
{
  const chaosScenario = makeBaseScenario();
  const chaosActor = chaosScenario.initialState.find(unit => unit.id === actorId);
  assert.ok(chaosActor, 'the Chaos fixture must contain the controlled Paladin');
  chaosActor.chaosMarks = 9;
  chaosActor.chaosRecoveryRate = 0.1;

  let eruptionCalls = 0;
  let recoveryCalls = 0;
  const chaosEruptionInputsProvider = args => {
    eruptionCalls += 1;
    assert.equal(args.phase, 'chaos_eruption');
    return {
      evidenceRef: 'fixture://r824/chaos/eruption',
      evidenceSha256: DIGEST('a'),
      slashBase: 10,
      turnBonus: 1,
      evasionRolls: {}
    };
  };
  const chaosRecoveryHealMultiplierProvider = args => {
    recoveryCalls += 1;
    assert.equal(args.phase, 'chaos_recovery');
    return {
      evidenceRef: 'fixture://r824/chaos/recovery',
      evidenceSha256: DIGEST('b'),
      complete: true,
      stage: 'pre_poison',
      multiplier: 1
    };
  };
  const chaosOwnerStartProviderIdentity = {
    id: 'r824-synthetic-chaos-owner-start',
    configSha256: DIGEST('c')
  };

  const chaosBaselineLegalActions = Runner.prepareCounterfactualRootDecision({
    scenario: chaosScenario,
    legalActionsProvider: standardProvider,
    perspectiveSide: 'ally',
    continuationPolicy: 'material_baseline',
    maxCandidates: 16,
    chaosEruptionInputsProvider,
    chaosRecoveryHealMultiplierProvider
  }).legalActions;
  assert.equal(chaosBaselineLegalActions.length, baselineLegalActions.length,
    'the synthetic Chaos owner-start transition must preserve the exact root legal candidate count');

  const chaosHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 824,
    turnNo: 5,
    actorId,
    baselineState: chaosScenario.initialState,
    sourceCursor: {
      sinceLogId: 200,
      lastLogId: 201,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'r824-chaos-owner-start-provider-pair',
      rationale: 'A synthetic pending-Chaos fixture requires the maintained paired Eruption and Recovery owner-start inputs.',
      evidenceRefs: ['fixture://r824/chaos/owner-start-pair'],
      options: [
        {
          id: 'chaos-owner-start-world-a',
          assumption: 'The pending Chaos lifecycle resolves with the supplied paired owner-start evidence.',
          evidenceClass: 'simulator_assumption',
          patches: []
        },
        {
          id: 'chaos-owner-start-world-b',
          assumption: 'The same pending Chaos lifecycle is evaluated in an independent actor-state/policy cell.',
          evidenceClass: 'simulator_assumption',
          patches: []
        }
      ]
    }]
  });

  const chaosProviderContextOptions = {
    stateWorldCount: 2,
    opponentPolicies: [lowTargetPolicy, highTargetPolicy],
    horizonPlies: 32,
    maxTotalBranches: 1024,
    chaosEruptionInputsProvider,
    chaosRecoveryHealMultiplierProvider,
    chaosOwnerStartProviderIdentity
  };
  // Root preflight is common to both evaluation modes, so reset the call
  // counters afterward and compare the exact provider traffic per rollout.
  eruptionCalls = 0;
  recoveryCalls = 0;
  const chaosContextProvider = createRolloutContextProvider(chaosProviderContextOptions);
  const chaosResult = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet: chaosHypothesisSet,
    actorId,
    baselineLegalActions: chaosBaselineLegalActions,
    rolloutContextProvider: chaosContextProvider
  });
  const baselineChaosProviderCalls = {
    eruption: eruptionCalls,
    recovery: recoveryCalls
  };
  assert.equal(chaosResult.worldPolicyEvaluations.length, 2);
  for (const world of chaosResult.worldPolicyEvaluations) {
    assert.equal(world.status, 'complete',
      'R824 must finish the pending-Chaos mechanics-world policy grid: '
        + JSON.stringify(world.matrix?.recommendationWithheldReasonCode));
    assert.equal(world.matrix.gridComplete, true);
    assert.equal(world.matrix.receiptGridComplete, true);
    assert.equal(world.matrix.expectedCellCount, 4);
    assert.equal(world.matrix.completedCellCount, 4);
    assert.ok(world.matrix.continuationReceiptCoverage.issuedReceiptCount > 0);
    assert.equal(world.matrix.continuationReceiptCoverage.unavailableReceiptCount, 0);
    assert.equal(world.matrix.continuationReceiptCoverage.omittedCellReceiptCount, 0);
  }
  assert.ok(baselineChaosProviderCalls.eruption >= 2,
    'the R824 public consumer must route Eruption evidence through each mechanics-world root preflight');
  assert.ok(baselineChaosProviderCalls.recovery >= 2,
    'the R824 public consumer must route Recovery evidence through each mechanics-world root preflight');

  // Requesting the optimization must not bypass branch-sensitive lifecycle
  // evidence. The producer should preserve the request in every receipt but
  // fall back to the ordinary owner-start transaction for every candidate.
  eruptionCalls = 0;
  recoveryCalls = 0;
  const chaosReuseRequestedContextProvider = createRolloutContextProvider({
    ...chaosProviderContextOptions,
    reusePrevalidatedRootDecision: true
  });
  const chaosReuseRequestedResult = MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet: chaosHypothesisSet,
    actorId,
    baselineLegalActions: chaosBaselineLegalActions,
    rolloutContextProvider: chaosReuseRequestedContextProvider
  });
  const requestedChaosProviderCalls = {
    eruption: eruptionCalls,
    recovery: recoveryCalls
  };
  assert.deepEqual(
    requestedChaosProviderCalls,
    baselineChaosProviderCalls,
    'reuse-requested Chaos fallback must preserve the exact Eruption/Recovery provider call counts'
  );
  assert.deepEqual(
    mechanicsWorldSemanticFingerprint(chaosReuseRequestedResult.worldPolicyEvaluations),
    mechanicsWorldSemanticFingerprint(chaosResult.worldPolicyEvaluations),
    'reuse-requested Chaos fallback must preserve every candidate, continuation receipt and terminal state'
  );
  assert.deepEqual(
    chaosReuseRequestedResult.ranking,
    chaosResult.ranking,
    'reuse-requested Chaos fallback must preserve exact cross-world candidate ranking'
  );
  assert.equal(chaosReuseRequestedResult.worldPolicyEvaluations.length, 2);
  for (const [index, world] of chaosReuseRequestedResult.worldPolicyEvaluations.entries()) {
    const baselineWorld = chaosResult.worldPolicyEvaluations[index];
    assert.equal(world.status, 'complete');
    assert.equal(world.producerDiagnostics?.rolloutConfiguration?.reusePrevalidatedRootDecision, true,
      'the requested optimization must be recorded at every Chaos mechanics-world cell');
    assert.deepEqual(
      world.matrix.continuationReceiptCoverage,
      baselineWorld.matrix.continuationReceiptCoverage,
      'Chaos fallback must preserve complete continuation receipt coverage'
    );
    assert.ok(world.producerDiagnostics.cells.every(cell =>
      cell.preparedRootDecisionReuse?.requested === true
        && cell.preparedRootDecisionReuse.candidateBranchCount === cell.candidateCount
        && cell.preparedRootDecisionReuse.reusedBranchCount === 0),
    'every Chaos cell must explicitly report requested=true, exact candidate count, and zero reused branches');
  }

  // A lone provider is not an optional partial feature: R173 requires both
  // halves and a stable owner-start identity to replay the same lifecycle.
  assert.throws(() => MechanicsR824.evaluateStrategicMovesAcrossMechanicsAndOpponentPolicies({
    hypothesisSet: chaosHypothesisSet,
    actorId,
    baselineLegalActions: chaosBaselineLegalActions,
    rolloutContextProvider() {
      const context = chaosContextProvider({
        initialState: chaosScenario.initialState,
        scenario: { scenarioId: 'r824-chaos-incomplete-pair', hypothesisTrace: [] },
        worldIndex: 0
      });
      delete context.chaosRecoveryHealMultiplierProvider;
      return context;
    }
  }), /Chaos Eruption and Recovery providers together/);
}

console.log('R824 mechanics-world × actor-state × response-policy continuation consumer and integrated scale benchmark passed');
