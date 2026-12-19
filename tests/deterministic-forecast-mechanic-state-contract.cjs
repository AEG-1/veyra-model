'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const effects = require('../src/core/effects.js');
const {
  REQUIRED_MECHANIC_STATE_FIELDS,
  resolveDeterministicAttackPreview
} = require('../src/strategy/deterministic_forecast.js');

function makeUnit(id, side) {
  return effects.makeCombatant({
    id, side, class: 'Warrior',
    maxHP: 100, hp: 100, shield: 0,
    resource: 0, resourceMax: 100, tokens: 0, tokensMax: 10,
    attackCore: 100, attackEquipment: 0, petAttackContribution: 0,
    defenseCore: 100, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  });
}

function preview(attacker, defender, combatants = [attacker, defender]) {
  return resolveDeterministicAttackPreview({
    attacker, defender, combatants,
    skill: { name: 'Slash', kind: 'atk' },
    turnBonus: 0,
    procConfig: [],
    eventKey: 'deterministic-mechanic-state-contract'
  });
}

function setSourceStates(unit) {
  unit.sourceFieldStates = Object.fromEntries(REQUIRED_MECHANIC_STATE_FIELDS.map(field => {
    const value = unit[field];
    return [field, typeof value === 'boolean'
      ? value ? 'boolean_true' : 'boolean_false'
      : value === 0 ? 'number_zero' : 'number_positive'];
  }));
}

function assertMechanicError(fn, field, reason) {
  assert.throws(fn, error => error
    && ['STRATEGY_MECHANIC_STATE_INVALID', 'STRATEGY_CHAOS_MARK_STATE_INVALID'].includes(error.code)
    && error.field === field
    && error.reason === reason);
}

{
  const attacker = makeUnit('attacker', 'ally');
  const defender = makeUnit('defender', 'enemy');
  assert.equal(preview(attacker, defender).selectedAction.skill, 'Slash');
}

// The Engine's damage formula reads petDefenseRaw from the defender only.
// Preserve that role distinction in the deterministic policy primitive.
{
  const attacker = makeUnit('attacker-without-raw-pet-defense', 'ally');
  const defender = makeUnit('defender-with-raw-pet-defense', 'enemy');
  delete attacker.petDefenseRaw;
  const result = preview(attacker, defender);
  assert.equal(result.selectedAction.skill, 'Slash',
    "an outgoing attack does not require the attacker's unused raw pet-defense input");
}

{
  const attacker = makeUnit('attacker-with-raw-pet-defense', 'ally');
  const defender = makeUnit('defender-without-attack-channels', 'enemy');
  delete defender.attackCore;
  delete defender.attackEquipment;
  delete defender.petAttackContribution;
  const result = preview(attacker, defender);
  assert.equal(result.selectedAction.skill, 'Slash',
    'the defender is validated against its defense read set, not attacker-private channels');
}

{
  const attacker = makeUnit('attacker-with-raw-pet-defense', 'ally');
  const defender = makeUnit('defender-without-raw-pet-defense', 'enemy');
  delete defender.petDefenseRaw;
  assert.throws(
    () => preview(attacker, defender),
    error => error
      && error.code === 'DETERMINISTIC_INPUT_INCOMPLETE'
      && error.message.includes('defender')
      && Array.isArray(error.missingFields)
      && error.missingFields.includes('petDefenseRaw'),
    'the defending row must still provide the exact raw pet-defense input'
  );
}

// Opponent resource is not part of every defender's read set. The Engine
// reads it only to derive an Assassin's default evade chance.
{
  const attacker = makeUnit('attacker', 'ally');
  const defender = makeUnit('mage-without-private-resource', 'enemy');
  defender.class = 'Mage';
  delete defender.resource;
  assert.equal(preview(attacker, defender).selectedAction.skill, 'Slash',
    'a non-Assassin defender does not require an unobserved resource value');
}

{
  const attacker = makeUnit('attacker', 'ally');
  const defender = makeUnit('assassin-without-resource-or-evade', 'enemy');
  defender.class = 'Assassin';
  delete defender.resource;
  assert.throws(
    () => preview(attacker, defender),
    error => error
      && error.code === 'DETERMINISTIC_INPUT_INCOMPLETE'
      && error.message.includes('defender')
      && Array.isArray(error.missingFields)
      && error.missingFields.includes('resource'),
    'an Assassin without explicit evade chance still requires resource for its default evade formula'
  );
}

{
  const attacker = makeUnit('attacker', 'ally');
  const defender = makeUnit('assassin-with-explicit-evade', 'enemy');
  defender.class = 'Assassin';
  delete defender.resource;
  defender.evadeChance = 0.05;
  assert.equal(preview(attacker, defender).selectedAction.skill, 'Slash',
    'an Assassin with explicit evade chance does not require the unused resource fallback');
}

// Optional defender evasion inputs must remain own-data observations. Reject
// malformed, inherited and accessor-backed values without invoking getters.
{
  const attacker = makeUnit('attacker', 'ally');
  const defender = makeUnit('assassin-with-malformed-evade', 'enemy');
  defender.class = 'Assassin';
  defender.evadeChance = '0.05';
  assert.throws(
    () => preview(attacker, defender),
    error => error?.code === 'DETERMINISTIC_INPUT_INCOMPLETE'
      && error.field === 'evadeChance'
      && error.reason === 'invalid_value'
  );
}

{
  const attacker = makeUnit('attacker', 'ally');
  const defender = makeUnit('assassin-with-accessor-evade', 'enemy');
  defender.class = 'Assassin';
  let getterCalls = 0;
  Object.defineProperty(defender, 'evadeChance', {
    enumerable: true, configurable: true,
    get() {
      getterCalls += 1;
      throw new Error('evadeChance accessor must not run');
    }
  });
  assert.throws(
    () => preview(attacker, defender),
    error => error?.code === 'DETERMINISTIC_INPUT_INCOMPLETE'
      && error.field === 'evadeChance'
      && error.reason === 'own_accessor'
  );
  assert.equal(getterCalls, 0);
}

{
  const attacker = makeUnit('attacker', 'ally');
  const defender = makeUnit('assassin-with-inherited-evade', 'enemy');
  defender.class = 'Assassin';
  Object.setPrototypeOf(defender, { evadeChance: 0.05 });
  assert.throws(
    () => preview(attacker, defender),
    error => error?.code === 'DETERMINISTIC_INPUT_INCOMPLETE'
      && error.field === 'evadeChance'
      && error.reason === 'inherited_value'
  );
}

{
  const attacker = makeUnit('attacker', 'ally');
  const defender = makeUnit('mage-with-malformed-resource', 'enemy');
  defender.class = 'Mage';
  defender.resource = '0';
  assert.throws(
    () => preview(attacker, defender),
    error => error?.code === 'DETERMINISTIC_INPUT_INCOMPLETE'
      && error.field === 'resource'
      && error.reason === 'invalid_value'
  );
}

{
  const attacker = makeUnit('attacker', 'ally');
  const defender = makeUnit('mage-with-accessor-resource', 'enemy');
  defender.class = 'Mage';
  delete defender.resource;
  let getterCalls = 0;
  Object.defineProperty(defender, 'resource', {
    enumerable: true, configurable: true,
    get() {
      getterCalls += 1;
      throw new Error('resource accessor must not run');
    }
  });
  assert.throws(
    () => preview(attacker, defender),
    error => error?.code === 'DETERMINISTIC_INPUT_INCOMPLETE'
      && error.field === 'resource'
      && error.reason === 'own_accessor'
  );
  assert.equal(getterCalls, 0);
}

{
  const attacker = makeUnit('attacker', 'ally');
  const defender = makeUnit('assassin-with-inherited-resource', 'enemy');
  defender.class = 'Assassin';
  delete defender.resource;
  Object.setPrototypeOf(defender, { resource: 25 });
  assert.throws(
    () => preview(attacker, defender),
    error => error?.code === 'DETERMINISTIC_INPUT_INCOMPLETE'
      && error.field === 'resource'
      && error.reason === 'inherited_value'
  );
}

// A valid optional descriptor callback cannot change an already-validated
// damage input and let the forecast clone/consume the mixed state.
{
  const attacker = makeUnit('attacker-readset-window', 'ally');
  const defender = makeUnit('defender-readset-window', 'enemy');
  defender.evadeChance = 0.15;
  const originalPetDefenseRaw = defender.petDefenseRaw;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  let evadeDescriptorCalls = 0;
  let mutationCalls = 0;
  const proxy = new Proxy(defender, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'evadeChance') {
        evadeDescriptorCalls += 1;
      }
      if (field === 'evadeChance' && evadeDescriptorCalls === 8 && mutationCalls === 0) {
        mutationCalls += 1;
        const current = originalGetOwnPropertyDescriptor(target, 'petDefenseRaw');
        Object.defineProperty(target, 'petDefenseRaw', {
          ...current,
          value: current.value + 1
        });
      }
      return originalGetOwnPropertyDescriptor(target, field);
    }
  });

  assert.throws(
    () => preview(attacker, proxy),
    error => error
      && error.code === 'DETERMINISTIC_INPUT_CHANGED_DURING_SNAPSHOT'
      && error.field === 'defender.petDefenseRaw'
      && error.reason === 'source_changed_during_snapshot',
    'a valid evadeChance descriptor callback that changes validated petDefenseRaw must reject before clone/Engine resolution'
  );
  assert.equal(evadeDescriptorCalls, 9,
    'the eighth descriptor read triggers the mutation and the next read is the post-optional-read confirmation');
  assert.equal(mutationCalls, 1,
    'the own-data mutation must occur inside the optional evadeChance descriptor callback');
  assert.equal(defender.petDefenseRaw, originalPetDefenseRaw + 1,
    'the caller-published mutation is preserved; the forecast refuses to consume the mixed read set');
}


// Both optional defender formula slots are part of the same source read set.
// A callback inspecting evadeChance cannot rewrite resource before it is read.
{
  const attacker = makeUnit('attacker-evade-resource-readset', 'ally');
  const defender = makeUnit('defender-evade-resource-readset', 'enemy');
  defender.class = 'Mage';
  defender.evadeChance = 0.15;
  defender.resource = 7;
  const originalResource = defender.resource;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  let evadeDescriptorCalls = 0;
  const proxy = new Proxy(defender, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'evadeChance') {
        evadeDescriptorCalls += 1;
        if (evadeDescriptorCalls === 8) {
          const current = originalGetOwnPropertyDescriptor(target, 'resource');
          Object.defineProperty(target, 'resource', {
            ...current,
            value: current.value + 1
          });
        }
      }
      return originalGetOwnPropertyDescriptor(target, field);
    }
  });

  assert.throws(
    () => preview(attacker, proxy),
    error => error
      && error.code === 'DETERMINISTIC_INPUT_CHANGED_DURING_SNAPSHOT'
      && error.field === 'defender.resource'
      && error.reason === 'source_changed_during_snapshot',
    'the optional evadeChance callback must not rewrite the separately-read defender resource'
  );
  assert.equal(evadeDescriptorCalls, 9,
    'the eighth evadeChance descriptor read mutates resource and the next read confirms the snapshot');
  assert.equal(defender.resource, originalResource + 1,
    'the caller mutation is preserved while the forecast rejects the mixed read set');
}

// A later optional resource callback cannot invalidate the already-read
// evadeChance value and still reach the roster clone.
{
  const attacker = makeUnit('attacker-resource-evade-readset', 'ally');
  const defender = makeUnit('defender-resource-evade-readset', 'enemy');
  defender.class = 'Mage';
  defender.evadeChance = 0.15;
  defender.resource = 7;
  const originalEvadeChance = defender.evadeChance;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  let resourceDescriptorCalls = 0;
  const proxy = new Proxy(defender, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'resource') {
        resourceDescriptorCalls += 1;
        if (resourceDescriptorCalls === 11) {
          const current = originalGetOwnPropertyDescriptor(target, 'evadeChance');
          Object.defineProperty(target, 'evadeChance', {
            ...current,
            value: current.value + 0.1
          });
        }
      }
      return originalGetOwnPropertyDescriptor(target, field);
    }
  });

  assert.throws(
    () => preview(attacker, proxy),
    error => error
      && error.code === 'DETERMINISTIC_INPUT_CHANGED_DURING_SNAPSHOT'
      && error.field === 'defender.evadeChance'
      && error.reason === 'source_changed_during_snapshot',
    'the optional resource callback must not rewrite the earlier evadeChance read'
  );
  assert.equal(resourceDescriptorCalls, 12,
    'the eleventh resource descriptor read mutates evadeChance and the next read confirms the snapshot');
  assert.equal(defender.evadeChance, originalEvadeChance + 0.1,
    'the caller mutation is preserved while the forecast rejects the mixed read set');
}

// The defender's optional-source Proxy callback must not poison the Array/Map
// operations used later by cloneRosterGraph and the attack preview.
{
  const attacker = makeUnit('attacker-before-poisoned-forecast', 'ally');
  const target = makeUnit('defender-proxy-poisons-forecast-intrinsics', 'enemy');
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalDefineProperty = Object.defineProperty;
  const originalArrayMapDescriptor =
    originalGetOwnPropertyDescriptor(Array.prototype, 'map');
  const originalMapGetDescriptor =
    originalGetOwnPropertyDescriptor(Map.prototype, 'get');
  let evadeDescriptorTrapCalls = 0;
  let poisonedArrayMapCalls = 0;
  let poisonedMapGetCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (field === 'evadeChance') {
        evadeDescriptorTrapCalls += 1;
        originalDefineProperty(Array.prototype, 'map', {
          ...originalArrayMapDescriptor,
          value() {
            poisonedArrayMapCalls += 1;
            throw new Error('replacement Array.prototype.map must never run');
          }
        });
        originalDefineProperty(Map.prototype, 'get', {
          ...originalMapGetDescriptor,
          value() {
            poisonedMapGetCalls += 1;
            throw new Error('replacement Map.prototype.get must never run');
          }
        });
      }
      return originalGetOwnPropertyDescriptor(inner, field);
    }
  });

  let previewError = null;
  try {
    preview(attacker, proxy);
  } catch (error) {
    previewError = error;
  } finally {
    // Restore first: the test assertions themselves must never run while the
    // page-realm methods under test are deliberately poisoned.
    originalDefineProperty(Array.prototype, 'map', originalArrayMapDescriptor);
    originalDefineProperty(Map.prototype, 'get', originalMapGetDescriptor);
  }
  assert.equal(previewError?.code, 'DETERMINISTIC_FORECAST_INTRINSICS_CHANGED',
    'a defender source callback that poisons downstream clone intrinsics must fail closed');
  assert.equal(evadeDescriptorTrapCalls, 1,
    'the exact attack preview must inspect optional evadeChance through the caller Proxy');
  assert.equal(poisonedArrayMapCalls, 0,
    'cloneRosterGraph must not call a replacement Array.prototype.map');
  assert.equal(poisonedMapGetCalls, 0,
    'cloneRosterGraph must not call a replacement Map.prototype.get');
}

{
  const attacker = makeUnit('attacker-without-raw-pet-defense', 'ally');
  const defender = makeUnit('defender-without-attack-channels', 'enemy');
  const unrelated = makeUnit('unrelated-roster-participant', 'ally');
  defender.class = 'Mage';
  delete attacker.petDefenseRaw;
  delete defender.resource;
  delete defender.attackCore;
  delete defender.attackEquipment;
  delete defender.petAttackContribution;
  delete unrelated.petDefenseRaw;
  assert.doesNotThrow(
    () => preview(attacker, defender, [defender, unrelated, attacker]),
    'exact attacker and defender objects keep their role-specific read sets when the roster order differs'
  );
}

{
  const attacker = makeUnit('attacker-with-raw-pet-defense', 'ally');
  const defender = makeUnit('defender-with-raw-pet-defense', 'enemy');
  const unrelated = makeUnit('unrelated-roster-participant', 'ally');
  delete unrelated.attackCore;
  assert.throws(
    () => preview(attacker, defender, [attacker, defender, unrelated]),
    error => error
      && error.code === 'DETERMINISTIC_INPUT_INCOMPLETE'
      && error.message.includes('combatants[2]')
      && error.missingFields.includes('attackCore'),
    'unrelated roster participants retain the conservative non-role-specific stat contract'
  );
}

// Live policy wrappers convert an incomplete mechanic-state input into a
// complete no-score result; they never leak the validator exception or choose
// a sibling candidate as though the roster state were known.
{
  const PolicyRuntime = require('../src/strategy/policy_runtime.js');
  const attacker = makeUnit('policy-attacker-missing-chaos', 'ally');
  const defender = makeUnit('policy-defender-missing-chaos', 'enemy');
  delete attacker.chaosMarks;
  const legalActions = [
    {
      actionId: 'slash-one', actorId: attacker.id, targetId: defender.id,
      skill: { name: 'Slash', kind: 'atk' }, kind: 'atk'
    },
    {
      actionId: 'slash-two', actorId: attacker.id, targetId: defender.id,
      skill: { name: 'Slash', kind: 'atk' }, kind: 'atk'
    }
  ];
  const before = structuredClone([attacker, defender]);
  const decision = PolicyRuntime.chooseMechanicsMove({
    state: { combatants: [attacker, defender] },
    actorId: attacker.id,
    legalActions,
    luckSamples: 0
  });
  assert.equal(decision.selectionStatus, 'abstain_incomplete_mechanic_state');
  assert.equal(decision.chosenAction, null);
  assert.equal(decision.chosenScore, null);
  assert.equal(decision.rankedActions.length, legalActions.length);
  assert.ok(decision.rankedActions.every(row => row.rankingEligible === false
    && row.decisionScore === null
    && row.decisionBasis === 'incomplete_mechanic_state_abstention'
    && row.inputValidation?.code === 'STRATEGY_CHAOS_MARK_STATE_INVALID'));
  assert.deepEqual(decision.rankedActions.map(row => row.action), legalActions,
    'the caller-verified legal action set remains complete and unchanged');
  assert.deepEqual([attacker, defender], before,
    'a policy abstention must not mutate live roster state');
}


// The regular model-driven selector must use the same fail-closed input gate
// as the mechanics-hypothesis selector. Complete public actor features do not
// make missing Burn state safe to score.
{
  const PolicyRuntime = require('../src/strategy/policy_runtime.js');
  const attacker = makeUnit('policy-attacker-missing-burn', 'ally');
  const defender = makeUnit('policy-defender-missing-burn', 'enemy');
  delete attacker.burnTurns;
  const action = {
    actionId: 'policy-slash-missing-burn',
    actorId: attacker.id,
    targetId: defender.id,
    skill: { name: 'Slash', kind: 'atk' },
    kind: 'atk'
  };
  const before = structuredClone([attacker, defender]);
  const decision = PolicyRuntime.chooseStrategicMove({
    state: { combatants: [attacker, defender] },
    actorId: attacker.id,
    legalActions: [action],
    luckSamples: 0
  });
  assert.equal(decision.selectionStatus, 'abstain_incomplete_mechanic_state');
  assert.equal(decision.chosenAction, null);
  assert.equal(decision.chosenScore, null);
  assert.equal(decision.rankedActions.length, 1);
  assert.equal(decision.rankedActions[0].decisionScore, null);
  assert.equal(decision.rankedActions[0].inputValidation.code, 'STRATEGY_MECHANIC_STATE_INVALID');
  assert.equal(decision.rankedActions[0].inputValidation.reasons[0].field, 'burnTurns');
  assert.deepEqual([attacker, defender], before,
    'the regular policy must abstain without mutating source combatants');
}

// A pre-existing unresolved action outcome remains the primary abstention
// when the same attempt also discovers incomplete mechanic state. Both blocker
// classes survive, the full candidate set remains intact, and no sibling score
// is manufactured from the partial roster.
{
  const PolicyRuntime = require('../src/strategy/policy_runtime.js');
  const attacker = makeUnit('mixed-attacker', 'ally');
  const defender = makeUnit('mixed-defender', 'enemy');
  delete attacker.chaosMarks;
  const unresolvedHeal = {
    actionId: 'heal-unresolved',
    actorId: attacker.id,
    targetId: defender.id,
    skill: { name: 'Heal', kind: 'heal' },
    kind: 'heal',
    outcomeStatus: 'unresolved',
    outcomeReasonCode: 'heal_multiplier_incomplete',
    outcomeUnresolvedInputs: ['heal_multiplier_evidence'],
    outcomeEvidence: 'fixture: source-backed Heal multiplier evidence is absent'
  };
  const slash = {
    actionId: 'slash-sibling',
    actorId: attacker.id,
    targetId: defender.id,
    skill: { name: 'Slash', kind: 'atk' },
    kind: 'atk'
  };
  const legalActions = [unresolvedHeal, slash];
  const decision = PolicyRuntime.chooseMechanicsMove({
    state: { combatants: [attacker, defender] },
    actorId: attacker.id,
    legalActions,
    luckSamples: 0
  });
  assert.equal(decision.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(decision.chosenAction, null);
  assert.equal(decision.chosenScore, null);
  assert.deepEqual(decision.rankedActions.map(row => row.action), legalActions);
  assert.ok(decision.rankedActions.every(row => row.rankingEligible === false
    && row.decisionScore === null));
  assert.equal(decision.rankedActions[0].decisionBasis, 'unresolved_action_outcome');
  assert.ok(decision.selectionBlockers.some(row =>
    row.skillName === 'Heal' && row.reasonCode === 'heal_multiplier_incomplete'));
  assert.ok(decision.selectionBlockers.some(row =>
    row.code === 'STRATEGY_CHAOS_MARK_STATE_INVALID' && row.field === 'chaosMarks'));
}

// Zero, false and Burn's terminal action latch are typed source state, not
// absent-state defaults. Optional R244 tags must match exact value knownness.
{
  const attacker = makeUnit('attacker-final-burn', 'ally');
  const defender = makeUnit('defender-final-burn', 'enemy');
  Object.assign(attacker, {
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: true
  });
  setSourceStates(attacker);
  setSourceStates(defender);
  assert.equal(preview(attacker, defender).selectedAction.skill, 'Slash');
}

// Burn lifecycle snapshots distinguish an active final tick, the
// accepted terminal-action tuple, a cleared clock, and a cleansed positive clock.
{
  const validTuples = [
    { burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false },
    { burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: true },
    { burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: true },
    { burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false },
    { burnTurns: 2, burnDamagePenaltyActive: false, burnActionPending: false }
  ];
  for (const tuple of validTuples) {
    const attacker = makeUnit('attacker-valid-burn-tuple', 'ally');
    const defender = makeUnit('defender-valid-burn-tuple', 'enemy');
    Object.assign(attacker, tuple);
    setSourceStates(attacker);
    setSourceStates(defender);
    assert.equal(preview(attacker, defender).selectedAction.skill, 'Slash');
  }

  const invalidTuples = [
    { burnTurns: 0, burnDamagePenaltyActive: true, burnActionPending: false,
      field: 'burnDamagePenaltyActive' },
    { burnTurns: 0, burnDamagePenaltyActive: true, burnActionPending: true,
      field: 'burnDamagePenaltyActive' },
    { burnTurns: 1, burnDamagePenaltyActive: false, burnActionPending: true,
      field: 'burnActionPending' },
    { burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true,
      field: 'burnActionPending' },
    { burnTurns: 2, burnDamagePenaltyActive: false, burnActionPending: true,
      field: 'burnActionPending' }
  ];
  for (const tuple of invalidTuples) {
    const attacker = makeUnit('attacker-invalid-burn-tuple', 'ally');
    const defender = makeUnit('defender-invalid-burn-tuple', 'enemy');
    const { field, ...state } = tuple;
    Object.assign(attacker, state);
    setSourceStates(attacker);
    setSourceStates(defender);
    assertMechanicError(() => preview(attacker, defender),
      field, 'inconsistent_burn_lifecycle_tuple');
  }
}

// Absent, inherited, accessor-backed, malformed and sidecar-mismatched fields
// are rejected before the Engine preview can coerce or default them.
{
  for (const field of REQUIRED_MECHANIC_STATE_FIELDS) {
    const attacker = makeUnit('attacker-absent-' + field, 'ally');
    const defender = makeUnit('defender-absent-' + field, 'enemy');
    delete attacker[field];
    assertMechanicError(() => preview(attacker, defender), field, 'absent');
  }

  const attacker = makeUnit('attacker-inherited-stun', 'ally');
  const defender = makeUnit('defender-inherited-stun', 'enemy');
  delete attacker.stunTurns;
  const prototype = Object.create(Object.getPrototypeOf(attacker));
  Object.defineProperty(prototype, 'stunTurns', {
    configurable: true, enumerable: true, value: 0
  });
  Object.setPrototypeOf(attacker, prototype);
  assertMechanicError(() => preview(attacker, defender), 'stunTurns', 'inherited');

  let getterCalls = 0;
  const accessor = makeUnit('attacker-accessor-burn', 'ally');
  const accessorTarget = makeUnit('defender-accessor-burn', 'enemy');
  Object.defineProperty(accessor, 'burnActionPending', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return false; }
  });
  assertMechanicError(() => preview(accessor, accessorTarget), 'burnActionPending', 'accessor');
  assert.equal(getterCalls, 0);

  const chaosAccessor = makeUnit('attacker-accessor-chaos', 'ally');
  const chaosAccessorTarget = makeUnit('defender-accessor-chaos', 'enemy');
  Object.defineProperty(chaosAccessor, 'chaosMarks', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 0; }
  });
  assertMechanicError(() => preview(chaosAccessor, chaosAccessorTarget), 'chaosMarks', 'accessor');
  assert.equal(getterCalls, 0,
    'the captured read set must not invoke Chaos Marks or Burn mechanic-state accessors');

  const malformed = makeUnit('attacker-malformed-burn', 'ally');
  const malformedTarget = makeUnit('defender-malformed-burn', 'enemy');
  malformed.burnTurns = '2';
  assertMechanicError(() => preview(malformed, malformedTarget),
    'burnTurns', 'invalid_nonnegative_safe_integer');

  const mismatched = makeUnit('attacker-source-mismatch', 'ally');
  const mismatchTarget = makeUnit('defender-source-mismatch', 'enemy');
  setSourceStates(mismatched);
  setSourceStates(mismatchTarget);
  mismatched.burnActionPending = true;
  assertMechanicError(() => preview(mismatched, mismatchTarget),
    'burnActionPending', 'source_state_value_mismatch');
}

{
  const attacker = makeUnit('attacker-bad-roster', 'ally');
  const defender = makeUnit('defender-bad-roster', 'enemy');
  const other = makeUnit('other-bad-roster', 'ally');
  other.stunTurns = 0.5;
  const before = structuredClone([attacker, defender, other]);
  assertMechanicError(() => preview(attacker, defender, [attacker, defender, other]),
    'stunTurns', 'invalid_nonnegative_safe_integer');
  assert.deepEqual([attacker, defender, other], before,
    'an invalid roster member must reject before deterministic preview mutates it');
}

// A hostile defender Proxy must not replace runtime collection intrinsics
// and then let the deterministic forecast continue into Engine code.
for (const intrinsic of ['map', 'mapGet']) {
  const attacker = makeUnit('attacker-proxy-intrinsic', 'ally');
  const target = makeUnit('defender-proxy-intrinsic', 'enemy');
  target.class = 'Assassin';
  let replacementCalls = 0;
  const prototype = intrinsic === 'map' ? Array.prototype : Map.prototype;
  const property = intrinsic === 'map' ? 'map' : 'get';
  const original = Object.getOwnPropertyDescriptor(prototype, property);
  const poisoned = {
    ...original,
    value: function () {
      replacementCalls += 1;
      throw new Error('poisoned forecast intrinsic was invoked');
    }
  };
  const defender = new Proxy(target, {
    getOwnPropertyDescriptor(inner, field) {
      if (field === 'evadeChance') {
        Object.defineProperty(prototype, property, poisoned);
      }
      return Reflect.getOwnPropertyDescriptor(inner, field);
    }
  });
  try {
    assert.throws(
      () => preview(attacker, defender, [attacker, defender]),
      error => error && error.code === 'DETERMINISTIC_FORECAST_INTRINSICS_CHANGED',
      'a Proxy descriptor trap that replaces ' + property + ' must fail closed'
    );
  } finally {
    Object.defineProperty(prototype, property, original);
  }
  assert.equal(replacementCalls, 0,
    'the poisoned ' + property + ' replacement must never be invoked');
}

console.log('Deterministic forecast mechanic-state contract passed: five own typed values required, source tags validated, no default/coercion.');
