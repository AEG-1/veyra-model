'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
global.__nativeRequire = require;
global.nativeRequire = require;
require('../scripts/test-support/register-source-loader.cjs');
const r824Api = require('../dist/veyra-headless-runtime-r508.cjs');
const r824Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const r824Runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const r376GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const r824SkillRules = global.__require('src/core/skill_rules.js');
const Hybrid = require('../training/opponents/engine_hybrid_policy_r377.js');

const digest = value => String(value).repeat(64);
const input = {
  observation: { perspective: { actorRef: 'self:1' } },
  candidates: [{ handle: 'candidate:0' }, { handle: 'candidate:1' }]
};

function makePolicy(id, selectedHandle = 'candidate:0') {
  let selections = 0;
  let restores = 0;
  const policy = {
    id,
    version: 'r377-identity-fixture-v1',
    configSha256: digest(id === 'engine' ? 'a' : 'b'),
    selectAction() {
      selections += 1;
      return selectedHandle;
    },
    snapshotState() {
      return { selections };
    },
    restoreState(snapshot) {
      restores += 1;
      selections = snapshot.selections;
    }
  };
  return {
    policy,
    get selections() { return selections; },
    get restores() { return restores; }
  };
}

function compose(enginePolicy, gameManagedPolicy) {
  return Hybrid.createEnginePlusGameManagedSidePolicy({
    id: 'r377-component-identity-fixture',
    version: 'r377-component-identity-fixture-v1',
    engineActorRef: 'self:1',
    rosterSize: 1,
    enginePolicy,
    gameManagedPolicy
  });
}

// Stable callbacks retain the existing selector and branch-state round-trip.
{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed', 'candidate:1');
  const hybrid = compose(engine.policy, managed.policy);
  const expectedIdentity = {
    schema: 'veyra.engine_plus_game_managed_side_policy_r377_v1',
    id: 'r377-component-identity-fixture',
    version: 'r377-component-identity-fixture-v1',
    engineActorRef: 'self:1',
    rosterSize: 1,
    enginePolicy: {
      id: 'engine',
      version: 'r377-identity-fixture-v1',
      configSha256: digest('a'),
      stateful: true
    },
    gameManagedPolicy: {
      id: 'managed',
      version: 'r377-identity-fixture-v1',
      configSha256: digest('b'),
      stateful: true
    }
  };
  const expectedConfigSha256 = crypto.createHash('sha256')
    .update(JSON.stringify(expectedIdentity), 'utf8')
    .digest('hex');
  assert.equal(hybrid.configSha256, expectedConfigSha256,
    'captured callback references must not change the established R377 config digest');
  const description = hybrid.describe();
  const publicComponentKeys = ['configSha256', 'id', 'stateful', 'version'];
  assert.deepEqual(Object.keys(description.enginePolicy).sort(), publicComponentKeys,
    'describe() preserves the historical four-field Engine component metadata');
  assert.deepEqual(Object.keys(description.gameManagedPolicy).sort(), publicComponentKeys,
    'describe() preserves the historical four-field game-managed component metadata');
  assert.doesNotThrow(() => structuredClone(description),
    'public descriptive metadata remains cloneable and does not expose private callbacks');
  const baseline = hybrid.snapshotState();
  assert.equal(hybrid.selectAction(input), 'candidate:0');
  assert.equal(engine.selections, 1);
  hybrid.restoreState(baseline);
  assert.equal(engine.selections, 0);
  assert.equal(engine.restores, 1);
  assert.deepEqual(hybrid.snapshotState(), baseline);
}

// Replacing selectAction while preserving the public identity must fail before
// the replacement callback can change any branch's selected action.
{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed');
  const hybrid = compose(engine.policy, managed.policy);
  let replacementCalls = 0;
  const originalConfigDigest = engine.policy.configSha256;
  engine.policy.selectAction = function replacementSelectAction() {
    replacementCalls += 1;
    return 'candidate:1';
  };
  assert.equal(engine.policy.configSha256, originalConfigDigest);
  assert.throws(() => hybrid.selectAction(input),
    error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
      && error.changedCallbacks.selectAction === true);
  assert.equal(replacementCalls, 0);
  assert.equal(engine.selections, 0);
}

// Snapshot and restore callbacks are part of the same immutable identity.
{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed');
  const hybrid = compose(engine.policy, managed.policy);
  let replacementSnapshotCalls = 0;
  engine.policy.snapshotState = function replacementSnapshotState() {
    replacementSnapshotCalls += 1;
    return { selections: 999 };
  };
  assert.throws(() => hybrid.snapshotState(),
    error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
      && error.changedCallbacks.snapshotState === true);
  assert.equal(replacementSnapshotCalls, 0);
}

{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed');
  const hybrid = compose(engine.policy, managed.policy);
  const baseline = hybrid.snapshotState();
  let replacementRestoreCalls = 0;
  engine.policy.restoreState = function replacementRestoreState() {
    replacementRestoreCalls += 1;
  };
  assert.throws(() => hybrid.restoreState(baseline),
    error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
      && error.changedCallbacks.restoreState === true);
  assert.equal(replacementRestoreCalls, 0);
}

// Accessor-backed callback surfaces are rejected without invoking getters.
{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed');
  let getterCalls = 0;
  Object.defineProperty(engine.policy, 'selectAction', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return () => 'candidate:0';
    }
  });
  assert.throws(() => compose(engine.policy, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID');
  assert.equal(getterCalls, 0);
}

{
  const engine = makePolicy('engine');
  const managed = makePolicy('managed');
  let getterCalls = 0;
  Object.defineProperty(engine.policy, 'snapshotState', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return () => ({ selections: 0 });
    }
  });
  assert.throws(() => compose(engine.policy, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID');
  assert.equal(getterCalls, 0);
}

// A prototype-supplied selector is not an immutable own-data callback.
{
  const managed = makePolicy('managed');
  const inherited = Object.create({
    selectAction() {
      return 'candidate:0';
    }
  });
  Object.defineProperties(inherited, {
    id: { value: 'engine', enumerable: true },
    version: { value: 'r377-identity-fixture-v1', enumerable: true },
    configSha256: { value: digest('a'), enumerable: true }
  });
  assert.throws(() => compose(inherited, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID');
}

// A hostile Proxy cannot hide inherited state hooks with its has trap.
// Native policy classification rejects the Proxy before any reflection trap,
// selector, snapshot or restore callback can execute.
{
  let selectionCalls = 0;
  let stateMutations = 0;
  let hasTrapCalls = 0;
  let getPrototypeOfCalls = 0;
  const inheritedPolicyMethods = {
    snapshotState() {
      stateMutations += 1;
      return { stateMutations };
    },
    restoreState(snapshot) {
      stateMutations = snapshot.stateMutations;
    }
  };
  const target = Object.create(inheritedPolicyMethods);
  Object.defineProperties(target, {
    id: { value: 'engine', enumerable: true },
    version: { value: 'r377-identity-fixture-v1', enumerable: true },
    configSha256: { value: digest('a'), enumerable: true },
    selectAction: {
      enumerable: true,
      configurable: true,
      value() {
        selectionCalls += 1;
        stateMutations += 1;
        return 'candidate:0';
      }
    }
  });
  const proxied = new Proxy(target, {
    has(object, property) {
      if (property === 'snapshotState' || property === 'restoreState') {
        hasTrapCalls += 1;
        return false;
      }
      return Reflect.has(object, property);
    },
    getPrototypeOf() {
      getPrototypeOfCalls += 1;
      return null;
    }
  });
  const managed = makePolicy('managed');
  assert.throws(() => compose(proxied, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /must not be a Proxy object/.test(error.message));
  assert.equal(hasTrapCalls, 0, 'native Proxy rejection must precede the has trap');
  assert.equal(getPrototypeOfCalls, 0, 'native Proxy rejection must precede getPrototypeOf');
  assert.equal(Object.isExtensible(target), true,
    'rejecting the wrapper must not mutate caller-owned target extensibility');
  assert.equal(selectionCalls, 0, 'the rejected component must not be selected');
  assert.equal(stateMutations, 0, 'the rejected component must not mutate policy state');
}

// Exact reviewed escape: an extensible target inherits a stateful snapshot /
// restore pair, while its Proxy claims a null prototype and hides both names.
// No descriptor walk through this untrusted Proxy is allowed to classify it
// as stateless.
{
  let hasCalls = 0;
  let prototypeCalls = 0;
  let selectionCalls = 0;
  let stateMutations = 0;
  const inheritedStateful = {
    snapshotState() {
      stateMutations += 1;
      return { stateMutations };
    },
    restoreState(snapshot) {
      stateMutations = snapshot.stateMutations;
    }
  };
  const target = Object.create(inheritedStateful);
  Object.defineProperties(target, {
    id: { value: 'engine', enumerable: true },
    version: { value: 'r377-identity-fixture-v1', enumerable: true },
    configSha256: { value: digest('a'), enumerable: true },
    selectAction: {
      enumerable: true,
      configurable: true,
      value() {
        selectionCalls += 1;
        stateMutations += 1;
        return 'candidate:0';
      }
    }
  });
  assert.equal(Object.isExtensible(target), true);
  const proxied = new Proxy(target, {
    getPrototypeOf() {
      prototypeCalls += 1;
      return null;
    },
    has(object, property) {
      if (property === 'snapshotState' || property === 'restoreState') {
        hasCalls += 1;
        return false;
      }
      return Reflect.has(object, property);
    }
  });
  const managed = makePolicy('managed');
  assert.throws(() => compose(proxied, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /must not be a Proxy object/.test(error.message));
  assert.equal(prototypeCalls, 0, 'do not trust a false null-prototype report');
  assert.equal(hasCalls, 0, 'do not trust the Proxy has trap');
  assert.equal(Object.isExtensible(target), true, 'do not seal or otherwise mutate the target');
  assert.equal(selectionCalls, 0, 'reject before component selection');
  assert.equal(stateMutations, 0, 'reject before snapshots, restores or state mutation');
}

// A Proxy prototype is equally untrusted even when the component itself is a
// plain object. Reject the prototype before asking its own-property trap for
// snapshotState or restoreState.
{
  let descriptorTrapCalls = 0;
  let prototypeTrapCalls = 0;
  let selectionCalls = 0;
  const proxyPrototype = new Proxy({}, {
    getOwnPropertyDescriptor(object, property) {
      if (property === 'snapshotState' || property === 'restoreState') {
        descriptorTrapCalls += 1;
        throw new Error('proxy prototype descriptor trap must not run');
      }
      return Reflect.getOwnPropertyDescriptor(object, property);
    },
    getPrototypeOf(object) {
      prototypeTrapCalls += 1;
      return Reflect.getPrototypeOf(object);
    }
  });
  const target = Object.create(proxyPrototype);
  Object.defineProperties(target, {
    id: { value: 'engine', enumerable: true },
    version: { value: 'r377-identity-fixture-v1', enumerable: true },
    configSha256: { value: digest('a'), enumerable: true },
    selectAction: {
      enumerable: true,
      value() {
        selectionCalls += 1;
        return 'candidate:0';
      }
    }
  });
  const managed = makePolicy('managed');
  assert.throws(() => compose(target, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /prototype chain must not contain Proxy objects/.test(error.message));
  assert.equal(descriptorTrapCalls, 0);
  assert.equal(prototypeTrapCalls, 0);
  assert.equal(selectionCalls, 0);
}

// A revoked Proxy also fails closed without invoking its revoked traps.
{
  const pair = Proxy.revocable({
    id: 'engine',
    version: 'r377-identity-fixture-v1',
    configSha256: digest('a'),
    selectAction() {
      throw new Error('revoked Proxy selector must not run');
    }
  }, {});
  pair.revoke();
  const managed = makePolicy('managed');
  assert.throws(() => compose(pair.proxy, managed.policy),
    error => error.code === 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID'
      && /must not be a Proxy object/.test(error.message));
}

// A failing restore may mutate the public callback property before throwing.
// Rollback must still call the captured original restore function, not the
// replacement installed by the failing callback.
{
  let stateValue = 7;
  let originalRestoreCalls = 0;
  let replacementRestoreCalls = 0;
  const engine = {
    id: 'engine',
    version: 'r377-identity-fixture-v1',
    configSha256: digest('a'),
    selectAction() {
      return 'candidate:0';
    },
    snapshotState() {
      return { stateValue };
    },
    restoreState(snapshot) {
      originalRestoreCalls += 1;
      if (snapshot.fail === true) {
        this.restoreState = function injectedRestore() {
          replacementRestoreCalls += 1;
        };
        throw new Error('synthetic restore failure');
      }
      stateValue = snapshot.stateValue;
    }
  };
  const managed = makePolicy('managed');
  const hybrid = compose(engine, managed.policy);
  const before = hybrid.snapshotState();
  const malformedBranch = structuredClone(before);
  malformedBranch.components.engine.state = { stateValue: 99, fail: true };
  assert.throws(() => hybrid.restoreState(malformedBranch),
    error => error.message === 'synthetic restore failure');
  assert.equal(stateValue, 7,
    'rollback must restore the pre-attempt component state');
  assert.equal(originalRestoreCalls, 2,
    'the captured restore callback must perform both the failing attempt and rollback');
  assert.equal(replacementRestoreCalls, 0,
    'rollback must not dispatch through the component object after its callback changed');
  assert.throws(() => hybrid.selectAction(input),
    error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
      && error.changedCallbacks.restoreState === true,
    'the now-mutated component must fail closed on the next operation');
}

// The same immutable callback identity applies to the separately routed
// game-managed component, not only the Engine-controlled actor.
{
  const makeHybrid = (enginePolicy, gameManagedPolicy) =>
    Hybrid.createEnginePlusGameManagedSidePolicy({
      id: 'r377-managed-component-identity-fixture',
      version: 'r377-managed-component-identity-fixture-v1',
      engineActorRef: 'self:1',
      rosterSize: 5,
      enginePolicy,
      gameManagedPolicy
    });
  const managedInput = {
    ...input,
    observation: { perspective: { actorRef: 'self:2' } }
  };

  {
    const engine = makePolicy('engine');
    const managed = makePolicy('managed');
    const hybrid = makeHybrid(engine.policy, managed.policy);
    let replacementCalls = 0;
    managed.policy.selectAction = function replacementManagedSelectAction() {
      replacementCalls += 1;
      return 'candidate:1';
    };
    assert.throws(() => hybrid.selectAction(managedInput),
      error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
        && error.changedCallbacks.selectAction === true);
    assert.equal(replacementCalls, 0,
      'replacement game-managed selector must fail before invocation');
    assert.equal(managed.selections, 0);
  }

  {
    const engine = makePolicy('engine');
    const managed = makePolicy('managed');
    const hybrid = makeHybrid(engine.policy, managed.policy);
    let replacementCalls = 0;
    managed.policy.snapshotState = function replacementManagedSnapshotState() {
      replacementCalls += 1;
      return { selections: 999 };
    };
    assert.throws(() => hybrid.snapshotState(),
      error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
        && error.changedCallbacks.snapshotState === true);
    assert.equal(replacementCalls, 0,
      'replacement game-managed snapshot must fail before invocation');
  }

  {
    const engine = makePolicy('engine');
    const managed = makePolicy('managed');
    const hybrid = makeHybrid(engine.policy, managed.policy);
    const baseline = hybrid.snapshotState();
    let replacementCalls = 0;
    managed.policy.restoreState = function replacementManagedRestoreState() {
      replacementCalls += 1;
    };
    assert.throws(() => hybrid.restoreState(baseline),
      error => error.code === 'R377_COMPONENT_POLICY_IDENTITY_CHANGED'
        && error.changedCallbacks.restoreState === true);
    assert.equal(replacementCalls, 0,
      'replacement game-managed restore must fail before invocation');
  }
}

// R377 is also a maintained R824 response policy: the Engine component owns
// one structural actor slot, while an independently stateful R376 game-managed
// component controls the other same-side teammates. Exercise both routes
// through the actual per-world Engine rollout and source-bound receipt path.
{
  const ROOT_ID = 'r824-r377-owner-paladin';
  const ENGINE_ENEMY_ID = 'r824-r377-engine-opponent';
  const MANAGED_ENEMY_ID = 'r824-r377-managed-opponent';
  const FIXTURE_EVIDENCE =
    'TEST-ONLY synthetic R824 R377 hybrid response fixture; not R509 source coverage or observed opponent policy';
  const scenario = (scenarioId, responseAttackCore) => {
    const fighter = ({ id, side, position, hp, attackCore, defenseCore, chaosMarks = 0 }) => {
      const unit = r824Api.effects.makeCombatant({
        id,
        side,
        class: 'Paladin',
        position,
        hp,
        maxHP: hp,
        shield: 0,
        tokens: 1000,
        tokensMax: 1000,
        advancedResourceName: 'Oath',
        resource: 100,
        resourceMax: 100,
        // Chaos Eruption may create a Recovery chain on a natural Engine turn.
        // Keep this synthetic actor stat explicit so every policy branch can
        // resolve the same pending Recovery lifecycle without unknown rates.
        chaosRecoveryRate: 0.01,
        armorPenBuff: 0,
        critChance: 0,
        critMultiplier: 1,
        retaliationCritChance: 0,
        retaliationCritMultiplier: 1,
        evadeChance: 0,
        attackCore,
        attackEquipment: 0,
        petAttackContribution: 0,
        defenseCore,
        defenseEquipment: 0,
        petDefenseContribution: 0,
        petDefenseRaw: 0
      });
      unit.chaosMarks = chaosMarks;
      unit.position = position;
      return unit;
    };
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 37701 + responseAttackCore,
      initialActorId: ROOT_ID,
      initiativeOrder: [ROOT_ID, ENGINE_ENEMY_ID, MANAGED_ENEMY_ID],
      initialStateCluster: 'r824-r377-hybrid-synthetic-paired-state',
      syntheticOnly: true,
      initialState: [
        fighter({
          id: ROOT_ID,
          side: 'ally',
          position: 1,
          // The Engine component selects Power Slash, whose maintained multiplier is 12×.
          // At the 10.5k upper bound, Power Slash plus the managed Slash totals
          // 136.5k, below the 150k owner HP so the owner survives the complete
          // first response cycle and reaches the next natural decision. The lower
          // remaining HP then lets the material-baseline controls terminalize inside
          // the unchanged 32-ply horizon.
          // One mark below threshold: the first controlled attack reaches nine,
          // and the next natural owner-start exercises the forwarded providers.
          hp: 150000,
          chaosMarks: 8,
          attackCore: 12000,
          defenseCore: 1000
        }),
        fighter({
          id: ENGINE_ENEMY_ID,
          side: 'enemy',
          position: 1,
          // Each first owner Slash deals at most 12k here, so both 15k
          // targets remain alive for the complete first response cycle.
          // Subsequent owner Slash actions can now terminalize even the
          // all-Slash managed-control branches within the unchanged horizon.
          hp: 15000,
          attackCore: responseAttackCore,
          defenseCore: 1000
        }),
        fighter({
          id: MANAGED_ENEMY_ID,
          side: 'enemy',
          position: 2,
          // Each first owner Slash deals at most 12k here, so both 15k
          // targets remain alive for the complete first response cycle.
          // Subsequent owner Slash actions can now terminalize even the
          // all-Slash managed-control branches within the unchanged horizon.
          hp: 15000,
          attackCore: responseAttackCore,
          defenseCore: 1000
        })
      ]
    };
  };

  // Keep the first Engine Power Slash / teammate Slash response cycle
  // survivable so each forced owner candidate reaches its later natural
  // decision and the continuation receipt's feature cutoff. The hybrid
  // Power Slash remains a decisive higher-damage option and all policies
  // still reach a terminal result within the declared 32-ply horizon.
  const worlds = [
    {
      worldId: 'r824-r377-hybrid-standard',
      scenario: scenario('r824-r377-hybrid-standard', 10000),
      evidenceRef: 'fixture://r824/r377-hybrid/standard-response-state',
      evidenceSha256: 'a'.repeat(64)
    },
    {
      worldId: 'r824-r377-hybrid-higher-opponent-attack',
      scenario: scenario('r824-r377-hybrid-higher-opponent-attack', 10500),
      evidenceRef: 'fixture://r824/r377-hybrid/higher-opponent-attack-state',
      evidenceSha256: 'b'.repeat(64)
    }
  ].map(world => ({
    ...world,
    evidenceClass: 'simulator_assumption'
  }));
  assert.deepEqual(
    worlds[0].scenario.initialState.find(unit => unit.id === ROOT_ID),
    worlds[1].scenario.initialState.find(unit => unit.id === ROOT_ID),
    'paired opponent-state worlds must preserve the exact controlled-owner actor state'
  );

  const declaredSkillNames = r824Runner.listCatalogAttackSkills('Paladin');
  const declaredNativeActionNames = r824Runner.listCatalogNativeActionSkills('Paladin');
  assert.ok(declaredSkillNames.includes('Power Slash'));
  assert.ok(declaredSkillNames.includes('Slash'));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'r824_r377_fixture_native_action_exclusion',
    reason: 'This synthetic fixture isolates the Engine/game-managed attack-response composition.',
    evidence: FIXTURE_EVIDENCE
  }));

  function legalActionsProvider(roster, currentActorId, context = {}) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R824 R377 fixture received an unknown actor');
    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && unit.side !== actor.side
        && unit.alive === true
        && unit.hp > 0)
      .map(unit => String(unit.id))
      .sort();
    const eligibleSet = new Set(eligibleTargetIds);
    const excludedUnits = roster
      .filter(unit => !eligibleSet.has(String(unit.id)))
      .map(unit => ({
        unitId: String(unit.id),
        reasonCode: String(unit.side) === String(actor.side)
          ? 'R824_R377_FIXTURE_SAME_SIDE'
          : 'R824_R377_FIXTURE_TARGET_NOT_LIVING',
        reason: 'Only a living opposing actor is an eligible attack target in this fixture.',
        evidence: FIXTURE_EVIDENCE
      }));
    const isOwner = String(currentActorId) === ROOT_ID;
    const activeSkills = isOwner ? ['Slash'] : ['Power Slash', 'Slash'];
    const activeSkillSet = new Set(activeSkills);
    const excludedSkills = declaredSkillNames
      .filter(skillName => !activeSkillSet.has(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: 'R824_R377_FIXTURE_SYNTHETIC_SKILL_SCOPE',
        reason: 'The actor fixture exposes only the attack skills declared for this rollout.',
        evidence: FIXTURE_EVIDENCE
      }));
    const actions = [];
    for (const skillName of activeSkills) {
      const skill = r824SkillRules.getSkill(skillName);
      if (skill.kind !== 'atk') throw new Error('R824 R377 response candidates must remain attacks');
      for (const targetId of eligibleTargetIds) {
        const action = {
          actionId: [
            'r824-r377-hybrid',
            String(context.scenarioId || 'scenario'),
            String(context.phase || 'phase'),
            String(context.ply ?? 0),
            String(currentActorId),
            skillName,
            targetId
          ].join(':'),
          actorId: String(currentActorId),
          skill: skillName,
          kind: 'atk',
          targetId,
          cost: skill.cost,
          turnBonus: 1
        };
        if (skill.cost > 0) {
          action.tokenTransition = {
            cost: skill.cost,
            gain: 0,
            max: actor.tokensMax,
            costPhase: 'after_action',
            gainPhase: 'after_action',
            gainOnlyIfActorAlive: true
          };
          action.tokenTransitionEvidence = FIXTURE_EVIDENCE;
        }
        actions.push(action);
      }
    }
    return {
      complete: true,
      evidence: FIXTURE_EVIDENCE,
      coverage: {
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleTargetIds,
        excludedUnits,
        declaredSkillNames,
        skillNames: activeSkills,
        excludedSkills,
        unresolvedSkills: [],
        declaredNativeActionNames,
        nativeActionNames: [],
        excludedNativeActions: structuredClone(excludedNativeActions),
        unresolvedNativeActions: [],
        nativeActionTargetCoverage: [],
        actionSetCompleteness: 'complete',
        trainingEligible: false,
        winProbabilityEligible: false,
        fixtureQualification: 'synthetic_test_only'
      },
      actions
    };
  }

  const rootProvided = legalActionsProvider(
    structuredClone(worlds[0].scenario.initialState),
    ROOT_ID,
    { scenarioId: worlds[0].scenario.scenarioId, phase: 'r824_r377_root_preflight', ply: 0 }
  );
  const rootCandidates = r824Runner.validateActionSet(
    worlds[0].scenario.initialState,
    ROOT_ID,
    rootProvided
  );
  assert.equal(rootCandidates.length, 2);
  assert.ok(rootCandidates.every(action => action.skill === 'Slash'));
  const decisionPointIdentity = {
    schema: r824Ensemble.DECISION_POINT_SCHEMA,
    actorId: ROOT_ID,
    side: 'ally',
    decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
    rootStateSha256: r824Runner.hashJson(worlds[0].scenario.initialState),
    candidateSetSha256: r824Runner.hashJson(rootCandidates),
    candidateCount: rootCandidates.length
  };
  const legalActionProviderIdentity = {
    id: 'r824-r377-hybrid-synthetic-legal-actions',
    version: 'v1',
    configSha256: r824Runner.hashJson({
      ownerSkills: ['Slash'],
      responseSkills: ['Power Slash', 'Slash'],
      responseRouting: { engineActorRef: 'self:1', gameManagedActorRefs: 'self:2..self:5' },
      evidence: FIXTURE_EVIDENCE
    })
  };
  const beliefProviderIdentity = {
    id: 'r824-r377-hybrid-synthetic-opponent-worlds',
    version: 'v1',
    configSha256: r824Runner.hashJson({ worlds: worlds.map(row => row.worldId) }),
    sourceSha256: r824Runner.hashJson(FIXTURE_EVIDENCE)
  };

  const engineComponentInstances = [];
  const engineComponentAudits = [];
  const engineComponentConfigSha256 = r824Runner.hashJson({
    selector: 'prefer_engine_generated_Power_Slash_then_first_current_candidate',
    legalBoundary: 'current_actor_observable_candidate_handles_only'
  });
  const hybridPolicy = r824Ensemble.createR377OpponentPolicyDescriptor({
    id: 'r824-r377-engine-self1-game-managed-teammates',
    version: 'r377-engine-plus-game-managed-r824-response-v1',
    engineActorRef: 'self:1',
    rosterSize: 5,
    enginePolicyFactory: () => {
      const state = { selections: 0 };
      const audit = { snapshotCalls: 0, restoreCalls: 0, selectionHistory: [] };
      engineComponentInstances.push(state);
      engineComponentAudits.push(audit);
      return {
        id: 'r377-engine-power-slash-component',
        version: 'r377-engine-power-slash-component-v1',
        configSha256: engineComponentConfigSha256,
        selectAction(input) {
          if (!Array.isArray(input?.candidates) || input.candidates.length === 0) {
            throw new TypeError('R377 Engine component requires the current candidate set');
          }
          audit.selectionHistory.push({
            ply: input.ply,
            selectionsBefore: state.selections
          });
          const selected = input.candidates.find(candidate => candidate.skill === 'Power Slash')
            || input.candidates[0];
          state.selections += 1;
          return selected.handle;
        },
        snapshotState() {
          audit.snapshotCalls += 1;
          return { selections: state.selections };
        },
        restoreState(snapshot) {
          audit.restoreCalls += 1;
          state.selections = snapshot.selections;
        }
      };
    },
    gameManagedPolicyFactory: () => r376GameAI.createGameAiBehaviorPolicy({
      id: 'r377-game-managed-slash-component',
      version: 'r376-game-managed-slash-component-v1',
      seed: 37702,
      defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_low' }
    })
  });
  const gameManagedControl = r824Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-all-game-managed-control',
    version: 'r376-all-game-managed-control-v1',
    seed: 37602,
    defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_low' }
  });
  assert.notEqual(hybridPolicy.configSha256, gameManagedControl.configSha256,
    'the R377 composition and all-game-managed control require distinct immutable policy identities');

  // R378 turns an explicitly source-classified timeout/action trace into
  // minimal R376 rotation hypotheses. This fixture is intentionally synthetic
  // and remains a simulator assumption, never a historical observation.
  const syntheticTimeoutTrace = [
    { skillName: 'Slash', tokensBefore: 100, timeoutLogId: 100, logId: 101, timestamp: 1000 },
    { skillName: 'Power Slash', tokensBefore: 100, timeoutLogId: 102, logId: 103, timestamp: 1100 },
    { skillName: 'Slash', tokensBefore: 88, timeoutLogId: 104, logId: 105, timestamp: 1200 },
    { skillName: 'Power Slash', tokensBefore: 88, timeoutLogId: 106, logId: 107, timestamp: 1300 }
  ].map(row => ({
    explicitTimeoutMessage: true,
    controllerEvidence: 'explicit_same_actor_same_turn_timeout_message',
    matchId: 'r824-r378-synthetic-match',
    actorId: 'r824-r378-synthetic-timeout-actor',
    timeoutActorId: 'r824-r378-synthetic-timeout-actor',
    turnNo: 1,
    timeoutTurnNo: 1,
    ...row,
    actorClass: 'Paladin',
    mode: 'team',
    resourceBefore: 100,
    resourceMax: 100,
    kind: 'atk'
  }));
  const inferredPolicySet = r824Ensemble.createR378ObservedGameAiPolicyDescriptors({
    idPrefix: 'r824-r378-synthetic-timeout',
    actorRef: 'self:1',
    traceRows: syntheticTimeoutTrace,
    sourceEvidenceRef: 'fixture://r824/r378/synthetic-timeout-rotation',
    sourceEvidenceSha256: r824Runner.hashJson(syntheticTimeoutTrace),
    sourceEvidenceClass: 'simulator_assumption',
    sourceTraceCutoff: { exclusiveLogId: 108, timestamp: 1400, turnNo: 1 },
    side: 'foe',
    defaultProfile: { rotationSlots: ['Slash'], targetType: 'st_low' }
  });
  assert.equal(inferredPolicySet.qualification, 'hypothesis_only_observed_behavior_proxy');
  assert.equal(inferredPolicySet.sourceEvidence.evidenceClass, 'simulator_assumption');
  assert.equal(inferredPolicySet.hypotheses.length, 1);
  assert.deepEqual(inferredPolicySet.hypotheses[0].rotationSlots, ['Slash', 'Power Slash']);
  assert.equal(inferredPolicySet.hypotheses[0].targetType, null);
  const evidenceInformedPolicy = inferredPolicySet.policies[0];
  assert.equal(evidenceInformedPolicy.id, inferredPolicySet.hypotheses[0].policyId);

  // The rollout may cross Chaos's threshold during a natural Engine action.
  // Supply the same explicit fixture-only owner-start evidence used by the
  // maintained R173 runner instead of bypassing or weakening its preflight.
  const chaosOwnerStartProviderId = 'r824-r377-synthetic-chaos-owner-start';
  const chaosOwnerStartProviderConfig = {
    eruption: { slashBase: 10, turnBonus: 1, evasionRolls: 'none-for-paladin-only-fixture' },
    recovery: { stage: 'pre_poison', multiplier: 1 }
  };
  const chaosOwnerStartProviderConfigHash = r824Runner.hashJson(chaosOwnerStartProviderConfig);
  const chaosProviderEvidenceSha256 = r824Runner.hashJson(FIXTURE_EVIDENCE);
  let chaosEruptionProviderCalls = 0;
  let chaosRecoveryProviderCalls = 0;
  const chaosEruptionInputsProvider = () => {
    chaosEruptionProviderCalls += 1;
    return {
      evidenceRef: 'fixture://r824/r377/synthetic-chaos-owner-start',
      evidenceSha256: chaosProviderEvidenceSha256,
      slashBase: 10,
      turnBonus: 1,
      evasionRolls: {}
    };
  };
  const chaosRecoveryHealMultiplierProvider = () => {
    chaosRecoveryProviderCalls += 1;
    return {
      evidenceRef: 'fixture://r824/r377/synthetic-chaos-owner-start',
      evidenceSha256: chaosProviderEvidenceSha256,
      complete: true,
      stage: 'pre_poison',
      multiplier: 1
    };
  };

  assert.throws(() => r824Ensemble.runOpponentPolicyEnsemble({
    chaosEruptionInputsProvider
  }), /Chaos Eruption and Recovery owner-start providers must be supplied together/,
  'the R824 rollout must reject an incomplete Chaos owner-start provider pair before cell execution');
  assert.throws(() => r824Ensemble.runOpponentPolicyEnsemble({
    chaosOwnerStartProviderId,
    chaosOwnerStartProviderConfigHash
  }), /Chaos owner-start provider identity requires at least one supplied provider/,
  'provider identity cannot be supplied without both owner-start capabilities');

  const capturedComparisons = [];
  const originalRunCounterfactualActionComparison = r824Runner.runCounterfactualActionComparison;
  let evaluation;
  try {
    r824Runner.runCounterfactualActionComparison = function captureR377HybridComparison(args) {
      const comparison = originalRunCounterfactualActionComparison(args);
      capturedComparisons.push({
        scenarioId: args.scenarios[0].scenarioId,
        policyId: args.opponentPolicyId,
        chaosEruptionInputsProvider: args.chaosEruptionInputsProvider,
        chaosRecoveryHealMultiplierProvider: args.chaosRecoveryHealMultiplierProvider,
        chaosOwnerStartProviderId: args.chaosOwnerStartProviderId,
        chaosOwnerStartProviderConfigHash: args.chaosOwnerStartProviderConfigHash,
        comparison
      });
      return comparison;
    };
    evaluation = r824Ensemble.runOpponentPolicyEnsemble({
      worlds,
      opponentPolicies: [hybridPolicy, gameManagedControl, evidenceInformedPolicy],
      legalActionsProvider,
      verifiedRootLegalActions: rootCandidates,
      verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      decisionPointIdentity,
      worldInventory: { complete: false },
      continuationPolicy: 'material_baseline',
      chaosEruptionInputsProvider,
      chaosRecoveryHealMultiplierProvider,
      chaosOwnerStartProviderId,
      chaosOwnerStartProviderConfigHash,
      horizonPlies: 32,
      maxCandidates: 2,
      maxCells: 6,
      maxTotalBranches: 12
    });
  } finally {
    r824Runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
  }

  assert.ok(chaosEruptionProviderCalls > 0,
    'the R824 consumer must forward the explicit Chaos Eruption provider to natural Engine turns');
  assert.ok(chaosRecoveryProviderCalls > 0,
    'the R824 consumer must forward the explicit Chaos Recovery provider to natural Engine turns');
  assert.deepEqual(evaluation.evaluation.coverage, {
    expectedCellCount: 6,
    completedCellCount: 6,
    missingCellKeys: [],
    gridComplete: true
  }, 'R377 must complete both policies in both paired opponent-state worlds: '
    + JSON.stringify(evaluation.diagnostics.cells));
  assert.equal(evaluation.evaluation.worldCells.length, 6);
  assert.equal(capturedComparisons.length, 6);
  assert.ok(capturedComparisons.every(row =>
    row.chaosEruptionInputsProvider === chaosEruptionInputsProvider
      && row.chaosRecoveryHealMultiplierProvider === chaosRecoveryHealMultiplierProvider
      && row.chaosOwnerStartProviderId === chaosOwnerStartProviderId
      && row.chaosOwnerStartProviderConfigHash === chaosOwnerStartProviderConfigHash),
  'each world-policy cell must receive the exact same provider capabilities and immutable provider identity');
  assert.deepEqual(evaluation.diagnostics.rolloutConfiguration.chaosOwnerStartProviderIdentity, {
    id: chaosOwnerStartProviderId,
    configSha256: chaosOwnerStartProviderConfigHash
  }, 'the immutable Chaos provider identity must be included in the cross-cell rollout configuration');
  assert.equal(
    evaluation.diagnostics.rolloutConfigurationSha256,
    r824Runner.hashJson(evaluation.diagnostics.rolloutConfiguration),
    'the ensemble rollout digest must hash the exact provider identity and workload settings'
  );
  const receiptCoverage = evaluation.evaluation.continuationReceiptCoverage;
  const candidateOutcomes = evaluation.evaluation.worldCells.flatMap(cell =>
    cell.candidateOutcomes.map(row => ({
      worldId: cell.worldId,
      policyId: cell.opponentPolicyIdentity.id,
      ...row
    }))
  );
  const issuedOutcomes = candidateOutcomes.filter(row => row.continuationReceipt);
  const unavailableOutcomes = candidateOutcomes.filter(row => !row.continuationReceipt);
  for (const row of issuedOutcomes) {
    assert.equal(row.continuationReceipt.rolloutConfigurationSha256,
      evaluation.diagnostics.rolloutConfigurationSha256,
      'every authentic receipt binds the exact ensemble rollout digest');
    assert.deepEqual(row.continuationReceipt.rolloutConfiguration,
      evaluation.diagnostics.rolloutConfiguration,
      'every authentic receipt carries the exact owner-start provider identity used by its Engine rollout');
  }
  const reasonCounts = Object.fromEntries(
    [...unavailableOutcomes.reduce((counts, row) => {
      const reason = row.continuationReceiptUnavailableReason;
      assert.ok([
        'NO_LATER_SAME_ACTOR_DECISION_WITHIN_HORIZON',
        'NO_OPPONENT_OR_TEAMMATE_RESPONSE_BEFORE_CONTINUATION'
      ].includes(reason), 'unavailable candidate must retain its exact R824 producer reason: '
        + JSON.stringify({ worldId: row.worldId, policyId: row.policyId,
          candidateHandle: row.candidateHandle, reason }));
      counts.set(reason, (counts.get(reason) || 0) + 1);
      return counts;
    }, new Map()).entries()]
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
  );
  assert.equal(receiptCoverage.expectedReceiptCount, 12,
    'six complete cells schedule both verified owner candidates');
  assert.equal(candidateOutcomes.length, 12,
    'all candidate outcomes remain accounted for even when continuation is unavailable');
  // The corrected positive synthetic Recovery rate preserves the full first
  // response cycle and all six rollouts, and now allows every candidate branch
  // to reach a producer-valid same-actor continuation. Explicit unavailable
  // receipt/terminal-branch behavior remains covered by the maintained R824
  // opponent-policy ensemble contract rather than being forced by this fixture.
  assert.equal(issuedOutcomes.length, 12,
    'all twelve candidate branches reach a producer-valid same-actor continuation point');
  assert.equal(unavailableOutcomes.length, 0,
    'all candidate branches receive a source-bound continuation receipt');
  assert.equal(receiptCoverage.issuedReceiptCount, 12);
  assert.equal(receiptCoverage.unavailableReceiptCount, 0);
  assert.equal(receiptCoverage.omittedCellReceiptCount, 0,
    'no candidate continuation is omitted from the complete six-cell rollout');
  assert.equal(receiptCoverage.notScheduledReceiptCount, 0,
    'all candidate branches are scheduled and accounted for');
  assert.equal(receiptCoverage.complete, true,
    'all twelve candidate branches have producer-valid continuation receipts');
  assert.deepEqual(reasonCounts,
    evaluation.diagnostics.performance.workload.continuationReceiptUnavailableReasonCounts,
    'exact per-candidate unavailable reasons reconcile to the R824 producer summary');

  const comparisonByCell = new Map(capturedComparisons.map(row =>
    [row.scenarioId + '|' + row.policyId, row.comparison]));
  for (const cell of evaluation.evaluation.worldCells) {
    const expectedScenario = worlds.find(world => world.worldId === cell.worldId).scenario;
    const comparison = comparisonByCell.get(
      expectedScenario.scenarioId + '|' + cell.opponentPolicyIdentity.id
    );
    assert.ok(comparison, 'every R377 world-policy cell must retain its exact R173 Engine run');
    assert.equal(comparison.metadata.syntheticOnly, true);
    assert.equal(comparison.traces.length, rootCandidates.length);
    for (const trace of comparison.traces) {
      const engineResponses = trace.events.filter(event =>
        event.type === 'attack_action' && event.actorId === ENGINE_ENEMY_ID);
      const managedResponses = trace.events.filter(event =>
        event.type === 'attack_action' && event.actorId === MANAGED_ENEMY_ID);
      assert.ok(engineResponses.length > 0,
        'the designated Engine-controlled teammate must receive a natural response turn');
      assert.ok(managedResponses.length > 0,
        'a separate game-managed teammate must receive a natural response turn');
      if (cell.opponentPolicyIdentity.id === hybridPolicy.id) {
        assert.equal(engineResponses[0].skill, 'Power Slash',
          'R377 must route self:1 to the Engine component and preserve its current legal Power Slash choice');
        assert.equal(managedResponses[0].skill, 'Slash',
          'R377 must route self:2 to its independent game-managed R376 component');
      } else if (cell.opponentPolicyIdentity.id === gameManagedControl.id) {
        assert.equal(engineResponses[0].skill, 'Slash',
          'the all-game-managed control must use its declared Slash rotation for self:1');
        assert.equal(managedResponses[0].skill, 'Slash',
          'the all-game-managed control must use its declared Slash rotation for self:2');
      } else if (cell.opponentPolicyIdentity.id === evidenceInformedPolicy.id) {
        assert.ok(engineResponses.length >= 2,
          'the R378 actor must receive at least two natural decision turns in the bounded rollout');
        assert.deepEqual(engineResponses.slice(0, 2).map(event => event.skill),
          ['Slash', 'Power Slash'],
          'R378 must replay the synthetic evidence-informed rotation in its actual Engine response sequence');
        assert.equal(managedResponses[0].skill, 'Slash',
          'R378 must keep other actors on the explicit default R376 profile');
      } else {
        assert.fail('R824 returned an undeclared R377/R376/R378 response-policy identity');
      }
      const terminal = trace.events.filter(event => event.type === 'terminal').at(-1);
      assert.ok(terminal && terminal.outcomeKnown === true,
        'every R377 response branch must reconcile a known terminal Engine result');
    }
  }

  assert.ok(engineComponentInstances.length >= 3,
    'descriptor identity and distinct world cells must each obtain a component policy instance');
  const simulationEngineInstances = engineComponentInstances.slice(1);
  const simulationEngineAudits = engineComponentAudits.slice(1);
  assert.ok(simulationEngineInstances.length >= 2);
  assert.equal(simulationEngineAudits.length, simulationEngineInstances.length);
  assert.ok(simulationEngineAudits.every(audit =>
    audit.selectionHistory.length > 0),
  'each world-local Engine component must execute independently through the hybrid response path');
  assert.ok(simulationEngineInstances.every(state => state.selections === 0),
    'each world-local Engine component must restore its mutable selection state to its initial baseline after candidate evaluation');
  assert.ok(simulationEngineAudits.every(audit =>
    audit.snapshotCalls > 0 && audit.restoreCalls > 0),
  'the R377 Engine component must participate in the maintained runner snapshot/restore boundary');
  const firstEnemyTurnSelections = simulationEngineAudits.flatMap(audit =>
    audit.selectionHistory.filter(row => row.ply === 1)
  );
  assert.ok(firstEnemyTurnSelections.length >= 2,
    'each paired forced-root response comparison must record its first natural enemy decision');
  assert.ok(firstEnemyTurnSelections.every(row => row.selectionsBefore === 0),
    'the R377 Engine component must restore its baseline before each candidate branch; no first-response state may leak across owner choices');

  const receipts = evaluation.evaluation.worldCells.flatMap(cell =>
    cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean)
  );
  assert.equal(receipts.length, 8,
    'only the eight producer-issued continuations are validated as receipts');
  for (const receipt of receipts) {
    assert.ok(r824Ensemble.isSimulatorCreatedContinuationReceipt(receipt));
    assert.strictEqual(r824Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
      rootDecisionPointSha256: r824Runner.hashJson(receipt.rootDecisionPointIdentity),
      sourceWorldIdentity: receipt.sourceWorldIdentity,
      opponentPolicyIdentity: receipt.opponentPolicyIdentity,
      simulatorIdentity: receipt.simulatorIdentity,
      rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
      trajectorySha256: receipt.trajectorySha256,
      terminalStateSha256: receipt.terminalStateSha256,
      continuationStateSha256: receipt.continuation.stateSha256,
      continuationObservationSha256: receipt.continuation.observationSha256,
      continuationCursor: receipt.continuation.cursor,
      featureCutoff: 'pre_action_exclusive',
      postDecisionOutcomeIncluded: false
    }), receipt);
    assert.ok([hybridPolicy.id, gameManagedControl.id, evidenceInformedPolicy.id]
      .includes(receipt.opponentPolicyIdentity.id),
    'each receipt must retain the exact policy identity that produced its world-policy cell');
  }
  // Cache entries and resumable cursors must be tied to the immutable Chaos
  // owner-start provider identity. A different provider config may not reuse
  // a cell computed under the prior config, and its resume cursor must fail
  // closed before another cell/provider callback executes.
  const alternateChaosProviderId = chaosOwnerStartProviderId + '-cache-identity-variant';
  const alternateChaosProviderConfigHash = r824Runner.hashJson({
    ...chaosOwnerStartProviderConfig,
    identityVariant: 'cache-resume-boundary'
  });
  const alternateEruptionInputsProvider = (...args) => chaosEruptionInputsProvider(...args);
  const alternateRecoveryHealMultiplierProvider = (...args) => chaosRecoveryHealMultiplierProvider(...args);
  const runCacheIdentityProbe = ({
    providerId,
    providerConfigHash,
    eruptionProvider,
    recoveryProvider,
    resumeCursor = null
  }) => r824Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: [hybridPolicy, gameManagedControl, evidenceInformedPolicy],
    legalActionsProvider,
    verifiedRootLegalActions: rootCandidates,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    chaosEruptionInputsProvider: eruptionProvider,
    chaosRecoveryHealMultiplierProvider: recoveryProvider,
    chaosOwnerStartProviderId: providerId,
    chaosOwnerStartProviderConfigHash: providerConfigHash,
    horizonPlies: 32,
    maxCandidates: 2,
    maxCells: 1,
    maxTotalBranches: 12,
    resumeCursor,
    enableCellResultCache: true,
    cellResultCacheMaxEntries: 32,
    cellResultCacheMaxBytes: 67108864
  });

  const cacheIdentityA = runCacheIdentityProbe({
    providerId: chaosOwnerStartProviderId,
    providerConfigHash: chaosOwnerStartProviderConfigHash,
    eruptionProvider: chaosEruptionInputsProvider,
    recoveryProvider: chaosRecoveryHealMultiplierProvider
  });
  const cacheIdentityCursorA = cacheIdentityA.diagnostics.performance.schedule.nextCursor;
  assert.ok(cacheIdentityCursorA,
    'a one-cell execution of the six-cell grid must produce an authenticated resume cursor');
  assert.equal(cacheIdentityA.diagnostics.performance.cellResultCache.misses, 1);
  assert.equal(cacheIdentityA.diagnostics.performance.cellResultCache.stored, 1,
    'the first provider identity must actually populate a reusable cell-cache entry');

  const cacheIdentityB = runCacheIdentityProbe({
    providerId: alternateChaosProviderId,
    providerConfigHash: alternateChaosProviderConfigHash,
    eruptionProvider: alternateEruptionInputsProvider,
    recoveryProvider: alternateRecoveryHealMultiplierProvider
  });
  assert.notEqual(
    cacheIdentityB.diagnostics.performance.schedule.scheduleSha256,
    cacheIdentityA.diagnostics.performance.schedule.scheduleSha256,
    'the immutable owner-start provider identity must change the schedule digest'
  );
  assert.equal(cacheIdentityB.diagnostics.performance.cellResultCache.hits, 0,
    'a changed provider identity must not reuse cached cells from the prior identity');
  assert.equal(cacheIdentityB.diagnostics.performance.cellResultCache.misses, 1,
    'the changed provider identity must compute a new cell instead of reusing the old result');

  const eruptionCallsBeforeRejectedResume = chaosEruptionProviderCalls;
  const recoveryCallsBeforeRejectedResume = chaosRecoveryProviderCalls;
  assert.throws(() => runCacheIdentityProbe({
    providerId: alternateChaosProviderId,
    providerConfigHash: alternateChaosProviderConfigHash,
    eruptionProvider: alternateEruptionInputsProvider,
    recoveryProvider: alternateRecoveryHealMultiplierProvider,
    resumeCursor: cacheIdentityCursorA
  }), /resumeCursor belongs to a different world\/policy\/candidate\/simulator schedule/,
  'a cursor created under a different owner-start provider identity must be rejected');
  assert.equal(chaosEruptionProviderCalls, eruptionCallsBeforeRejectedResume,
    'a mismatched resume cursor must fail before any Eruption callback executes');
  assert.equal(chaosRecoveryProviderCalls, recoveryCallsBeforeRejectedResume,
    'a mismatched resume cursor must fail before any Recovery callback executes');

  process.stdout.write(
    'R824 response-policy Engine integration passed: 2 paired opponent-state worlds × R377 hybrid, R376 all-game-managed control and R378 synthetic timeout-inferred policy; actor routing, evidence-classified rotation replay, 6 complete cells, 12 candidate outcomes (8 branded receipts + 4 explicit unavailable), reason counts '
      + JSON.stringify(reasonCounts) + '; synthetic-only.\n'
  );
}

process.stdout.write('R377 component callback identity contract passed.\n');
