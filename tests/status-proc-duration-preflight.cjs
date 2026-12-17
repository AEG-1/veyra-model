'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

function fighter(id, side) {
  return api.effects.makeCombatant({
    id, side, maxHP: 100000, hp: 100000, shield: 0,
    tokens: 0, tokensMax: 20,
    attackCore: 100, attackEquipment: 20,
    petAttackContribution: 0,
    defenseCore: 50, defenseEquipment: 10,
    petDefenseContribution: 0,
    petDefenseRaw: 0,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, class: 'Warrior', chaosMarks: 0
  });
}

// Proc configuration must apply the same decrementable owner-turn duration
// invariant as the Frostfire effect transition before any primary hit mutates
// the participants. Number.isInteger() alone admits 2**53 and 2**54.
for (const invalidDuration of [2 ** 53, 2 ** 54]) {
  const eventKey = 'frostfire-proc-unsafe-duration-' + String(invalidDuration);
  const attacker = fighter(eventKey + '-attacker', 'ally');
  const defender = fighter(eventKey + '-defender', 'enemy');
  const before = structuredClone([attacker, defender]);

  assert.throws(() => api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new api.triggers.RandomStream(55142),
    procConfig: [{
      name: 'frostfire-proc-unsafe-duration',
      chance: 1,
      effect: 'frostfire',
      totalDamage: 15,
      duration: invalidDuration
    }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error instanceof TypeError
    && error.code === 'STRATEGY_STATUS_PROC_INPUT_INVALID'
    && error.effect === 'frostfire'
    && error.field === 'duration'
    && /positive safe integer/.test(error.message));
  assert.deepEqual([attacker, defender], before,
    'unsafe Frostfire proc duration must reject before any exchange mutation');
}

// Normal safe-integer proc durations and explicit damage continue to apply.
{
  const attacker = fighter('frostfire-proc-valid-attacker', 'ally');
  const defender = fighter('frostfire-proc-valid-defender', 'enemy');
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' },
    eventKey: 'frostfire-proc-valid',
    rng: new api.triggers.RandomStream(55143),
    procConfig: [{
      name: 'frostfire-proc-valid',
      chance: 1,
      effect: 'frostfire',
      totalDamage: 15,
      duration: 2
    }],
    combatants: [attacker, defender],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'frostfire').applied.turns, 2);
  assert.equal(defender.frostfireEffects.length, 1);
  assert.equal(defender.frostfireEffects[0].remainingDamage, 15);
  assert.equal(defender.frostfireEffects[0].turnsRemaining, 2);
}

// A triggered Stun must validate its actual status destination before the
// exchange or its paired Oathshield grant mutates either participant. The
// Stun target is the defender by default; Oathshield may protect another ally.
function makeStunPreflightFixture(prefix, chance = 1) {
  const owner = fighter(prefix + '-owner', 'ally');
  const target = fighter(prefix + '-target', 'enemy');
  const proc = {
    name: prefix + '-stun',
    effect: 'stun',
    chance,
    duration: 1,
    oathshieldRate: 0.10,
    oathshieldRecipientId: owner.id,
    oathshieldBalanceProfile: 'capture_era'
  };
  return { owner, target, proc };
}
function snapshotStunPreflightCombatants(owner, target) {
  return {
    owner: {
      hp: owner.hp, shield: owner.shield, alive: owner.alive,
      cooldown: owner.oathShieldCooldown,
      layer: structuredClone(owner.oathShieldLayer)
    },
    target: {
      hp: target.hp, shield: target.shield, alive: target.alive
    }
  };
}
function assertStunPreflightNoMutation(fixture, expectedReason, label) {
  const before = snapshotStunPreflightCombatants(fixture.owner, fixture.target);
  assert.throws(() => api.engine.resolveAttack({
    attacker: fixture.owner,
    defender: fixture.target,
    skill: { name: 'Slash' },
    eventKey: label,
    rng: new api.triggers.RandomStream(55154),
    procConfig: [fixture.proc],
    combatants: [fixture.owner, fixture.target],
    resourceTransition: null,
    riderOutcomes: {}
  }), error => error instanceof TypeError
    && error.code === 'STRATEGY_STUN_STATUS_STATE_INVALID'
    && error.field === 'stunTurns'
    && error.reason === expectedReason,
  label + ': invalid Stun destination must fail in preflight');
  assert.deepEqual(snapshotStunPreflightCombatants(fixture.owner, fixture.target), before,
    label + ': HP, shield, Oathshield layer and owner cooldown remain unchanged');
}
{
  const fixture = makeStunPreflightFixture('stun-nonwritable-counter');
  Object.defineProperty(fixture.target, 'stunTurns', {
    value: 0, enumerable: true, configurable: true, writable: false
  });
  assertStunPreflightNoMutation(fixture, 'not_writable', 'non-writable Stun counter');
}
{
  let getterCalls = 0;
  const fixture = makeStunPreflightFixture('stun-accessor-counter');
  Object.defineProperty(fixture.target, 'stunTurns', {
    enumerable: true, configurable: true,
    get() { getterCalls += 1; return 0; }
  });
  assertStunPreflightNoMutation(fixture, 'accessor', 'accessor-backed Stun counter');
  assert.equal(getterCalls, 0, 'Stun counter validation and formula reads must not invoke its getter');
}
{
  // The same known non-trigger must remain getter-free even when a different
  // ally has an active Aegis protection link. The Aegis-owned clone path must
  // receive a descriptor-sanitized attacker and roster, not the originals.
  const fixture = makeStunPreflightFixture('stun-aegis-known-nontrigger', 0);
  fixture.proc.recipient = 'attacker';
  const aegisRecipient = fighter('stun-aegis-recipient', 'ally');
  api.effects.applyAegisProtection(aegisRecipient, fixture.owner, {
    sacredOathExtended: false
  });
  assert.equal(aegisRecipient.aegisProtections.length, 1);
  assert.equal(aegisRecipient.aegisProtections[0].protectorId, fixture.owner.id);
  let getterCalls = 0;
  Object.defineProperty(fixture.owner, 'stunTurns', {
    enumerable: true, configurable: true,
    get() { getterCalls += 1; return 0; }
  });
  const result = api.engine.resolveAttack({
    attacker: fixture.owner,
    defender: fixture.target,
    skill: { name: 'Slash' },
    eventKey: 'stun-aegis-known-nontrigger',
    rng: new api.triggers.RandomStream(55158),
    procConfig: [fixture.proc],
    combatants: [fixture.owner, fixture.target, aegisRecipient],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'stun').triggered, false);
  assert.equal(getterCalls, 0,
    'Aegis individual and aggregate preview clones must not invoke the original attacker Stun accessor');
  // The owner attack and retaliation legitimately change HP. The Aegis link
  // is also consumed at the end of its applier action. The no-proc contract is
  // that no Oathshield layer/cooldown or shield amount is granted or refreshed.
  assert.equal(fixture.owner.oathShieldCooldown, 0);
  assert.equal(fixture.owner.oathShieldLayer, null);
  assert.equal(fixture.owner.shield, 0);
  assert.equal(fixture.target.shield, 0);
  assert.equal(fixture.owner.hp < 100000, true, 'ordinary retaliation still commits');
  assert.equal(fixture.target.hp < 100000, true, 'ordinary primary damage still commits');
  assert.equal(aegisRecipient.hp, 100000);
  assert.deepEqual(aegisRecipient.aegisProtections, [],
    'the third-party Aegis link expires at the end of the protector action');
}
{
  // A false trigger is a known no-application outcome. An invalid destination
  // must not be promoted into an action-wide error when no Stun is applied.
  let getterCalls = 0;
  const fixture = makeStunPreflightFixture('stun-known-nontrigger', 0);
  fixture.proc.recipient = 'attacker';
  Object.defineProperty(fixture.owner, 'stunTurns', {
    enumerable: true, configurable: true,
    get() { getterCalls += 1; return 0; }
  });
  const result = api.engine.resolveAttack({
    attacker: fixture.owner,
    defender: fixture.target,
    skill: { name: 'Slash' },
    eventKey: 'stun-known-nontrigger',
    rng: new api.triggers.RandomStream(55155),
    procConfig: [fixture.proc],
    combatants: [fixture.owner, fixture.target],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'stun').triggered, false);
  assert.equal(fixture.owner.oathShieldCooldown, 0);
  assert.equal(fixture.owner.oathShieldLayer, null);
  assert.equal(getterCalls, 0, 'a known non-trigger must not consult the invalid Stun accessor');
}
{
  // Runebound Slash requests the wider attacker shield/formula snapshot, but
  // an accessor-backed Stun counter remains irrelevant on a known false
  // trigger. It must not be read or make the unrelated shield action fail.
  const fixture = makeStunPreflightFixture('stun-runebound-known-nontrigger', 0);
  fixture.owner.class = 'Magic Knight';
  fixture.owner.role = 'Mage';
  fixture.owner.resource = 0;
  fixture.owner.resourceMax = 100;
  fixture.owner.advanced_resource_name = 'Runic Energy';
  fixture.proc.recipient = 'attacker';
  let getterCalls = 0;
  Object.defineProperty(fixture.owner, 'stunTurns', {
    enumerable: true, configurable: true,
    get() { getterCalls += 1; return 0; }
  });
  const result = api.engine.resolveAttack({
    attacker: fixture.owner,
    defender: fixture.target,
    skill: { name: 'Runebound Slash' },
    eventKey: 'stun-runebound-known-nontrigger',
    rng: new api.triggers.RandomStream(55159),
    procConfig: [fixture.proc],
    combatants: [fixture.owner, fixture.target],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'stun').triggered, false);
  assert.equal(getterCalls, 0,
    'the Runebound attacker shield projection must not inspect an unrelated known-nontrigger Stun accessor');
  assert.equal(fixture.owner.oathShieldCooldown, 0);
  assert.equal(fixture.owner.oathShieldLayer, null);
}
{
  // The direct Engine must not reinterpret absent defender Stun state as zero.
  // Its typed input error occurs before any damage or Oathshield mutation.
  const fixture = makeStunPreflightFixture('stun-missing-defender-state');
  delete fixture.target.stunTurns;
  assertStunPreflightNoMutation(fixture, 'missing_own_data',
    'missing defender Stun formula input');
}
{
  // The deterministic forecast boundary converts the same Engine input gap
  // into an unresolved candidate blocker instead of a browser/runtime throw.
  const owner = fighter('stun-forecast-owner', 'ally');
  const target = fighter('stun-forecast-target', 'enemy');
  for (const unit of [owner, target]) {
    unit.petAttackContribution = 0;
    unit.petDefenseContribution = 0;
    unit.petDefenseRaw = 0;
  }
  delete target.stunTurns;
  const before = structuredClone([owner, target]);
  const decision = api.chooseStrategicMove({
    state: { combatants: [owner, target] },
    actorId: owner.id,
    legalActions: [{
      actorId: owner.id,
      targetId: target.id,
      skill: { name: 'Slash' }
    }],
    luckSamples: 0
  });
  assert.equal(decision.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(decision.chosenAction, null);
  assert.equal(decision.chosenScore, null);
  assert.equal(decision.rankedActions.length, 1);
  assert.equal(decision.rankedActions[0].outcomeStatus, 'unresolved');
  assert.equal(decision.rankedActions[0].outcomeReasonCode, 'stun_status_state_unknown');
  assert.deepEqual(decision.rankedActions[0].outcomeUnresolvedInputs, ['defender.stunTurns']);
  assert.equal(decision.rankedActions[0].inputValidation.status, 'unavailable');
  assert.equal(decision.selectionBlockers[0].reasonCode, 'stun_status_state_unknown');
  assert.deepEqual([owner, target], before, 'unavailable forecast must not mutate combatants');
}
{
  // The same omitted destination is rejected before damage when the Stun
  // trigger is confirmed; it must not fail later after Oathshield is granted.
  const fixture = makeStunPreflightFixture('stun-missing-counter-triggered');
  delete fixture.target.stunTurns;
  assertStunPreflightNoMutation(fixture, 'missing_own_data',
    'missing Stun counter on triggered proc');
}
{
  const fixture = makeStunPreflightFixture('stun-valid-counter');
  const result = api.engine.resolveAttack({
    attacker: fixture.owner,
    defender: fixture.target,
    skill: { name: 'Slash' },
    eventKey: 'stun-valid-counter',
    rng: new api.triggers.RandomStream(55156),
    procConfig: [fixture.proc],
    combatants: [fixture.owner, fixture.target],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'stun').applied.turns, 1);
  assert.equal(result.procs.find(row => row.effect === 'stun').applied.oathshield.activated, true);
  assert.equal(fixture.target.stunTurns, 1);
  assert.equal(fixture.owner.oathShieldCooldown, 3);
  assert.equal(fixture.owner.oathShieldLayer.turnsRemaining, 2);
}

{
  // A read-only but valid Stun clock is sufficient for the retaliation
  // formula when no Stun is applied. Writability is required only when the
  // confirmed proc actually targets that combatant.
  const fixture = makeStunPreflightFixture('stun-readonly-known-nontrigger', 0);
  Object.defineProperty(fixture.target, 'stunTurns', {
    value: 0, enumerable: true, configurable: true, writable: false
  });
  const result = api.engine.resolveAttack({
    attacker: fixture.owner,
    defender: fixture.target,
    skill: { name: 'Slash' },
    eventKey: 'stun-readonly-known-nontrigger',
    rng: new api.triggers.RandomStream(55160),
    procConfig: [fixture.proc],
    combatants: [fixture.owner, fixture.target],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.equal(result.procs.find(row => row.effect === 'stun').triggered, false);
  assert.equal(fixture.owner.oathShieldCooldown, 0);
  assert.equal(fixture.owner.oathShieldLayer, null);
}
// Hostile descriptor reflection must stay inside the typed unavailable
// candidate path. These cases cover the material-evaluator descriptor
// preflight and the Engine snapshot ownKeys fallback. A transparent Proxy with
// valid own-data fields is separately accepted only after descriptor detachment.
function assertProxyStunCandidateUnavailable(owner, target, targetProxy, label, weights = { stunTurnPenalty: 1 }) {
  const before = structuredClone([owner, target]);
  // Exercise the Strategic Move policy directly: the public headless
  // wrapper first builds an actor-observation projection and rejects Proxies
  // independently of Stun mechanics, which is a different boundary.
  const decision = api.strategicPolicy.chooseStrategicMove({
    state: { combatants: [owner, targetProxy] },
    actorId: owner.id,
    legalActions: [{
      actorId: owner.id,
      targetId: target.id,
      skill: { name: 'Slash' }
    }],
    weights,
    luckSamples: 0
  });
  assert.equal(decision.selectionStatus, 'abstain_unresolved_action_outcomes',
    label + ': hostile Stun snapshot must abstain instead of throwing or ranking');
  assert.equal(decision.chosenAction, null);
  assert.equal(decision.chosenScore, null);
  assert.equal(decision.rankedActions.length, 1);
  assert.equal(decision.rankedActions[0].outcomeStatus, 'unresolved');
  assert.equal(decision.rankedActions[0].outcomeReasonCode, 'stun_status_state_unknown');
  assert.equal(decision.rankedActions[0].rankingEligible, false);
  assert.deepEqual([owner, target], before, label + ': failed preflight must not mutate combatants');
}
{
  const fixture = makeStunPreflightFixture('stun-proxy-descriptor-trap');
  const targetProxy = new Proxy(fixture.target, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'stunTurns') throw new Error('synthetic descriptor trap');
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assertProxyStunCandidateUnavailable(fixture.owner, fixture.target, targetProxy, 'throwing Stun descriptor trap');
}
{
  // With the Stun penalty weight disabled, weighted-input preflight does not
  // inspect the counter. The material baseline still reports status load, so
  // its descriptor read must independently normalize reflection failure into
  // the same typed unresolved candidate path (not leak a raw Proxy exception).
  const fixture = makeStunPreflightFixture('stun-proxy-disabled-weight');
  const targetProxy = new Proxy(fixture.target, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'stunTurns') throw new Error('synthetic disabled-weight descriptor trap');
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assertProxyStunCandidateUnavailable(
    fixture.owner, fixture.target, targetProxy, 'disabled-weight Stun descriptor trap',
    { stunTurnPenalty: 0 }
  );
}
{
  const fixture = makeStunPreflightFixture('stun-proxy-ownkeys-trap');
  let getterCalls = 0;
  const targetProxy = new Proxy(fixture.target, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'stunTurns') {
        return {
          configurable: true,
          enumerable: true,
          get() { getterCalls += 1; return 0; }
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    ownKeys() { throw new Error('synthetic ownKeys trap'); }
  });
  assertProxyStunCandidateUnavailable(fixture.owner, fixture.target, targetProxy, 'throwing Stun ownKeys trap');
  assert.equal(getterCalls, 0,
    'bounded descriptor fallback must not invoke the Stun accessor');
}
{
  const fixture = makeStunPreflightFixture('stun-proxy-descriptor-backed');
  let getTrapCalls = 0;
  const originalState = structuredClone([fixture.owner, fixture.target]);
  const inputFor = target => ({
    state: { combatants: [fixture.owner, target] },
    actorId: fixture.owner.id,
    legalActions: [{
      actorId: fixture.owner.id,
      targetId: fixture.target.id,
      skill: { name: 'Slash' }
    }],
    weights: { stunTurnPenalty: 1 },
    luckSamples: 0
  });
  const baseline = api.strategicPolicy.chooseStrategicMove(
    inputFor(fixture.target)
  );
  const targetProxy = new Proxy(fixture.target, {
    get(target, field, receiver) {
      getTrapCalls += 1;
      return Reflect.get(target, field, receiver);
    }
  });
  const decision = api.strategicPolicy.chooseStrategicMove(
    inputFor(targetProxy)
  );
  assert.equal(getTrapCalls, 0,
    'the caller Proxy must be consumed only through own descriptors, never [[Get]]');
  assert.equal(decision.selectionStatus, baseline.selectionStatus,
    'a descriptor-backed Proxy snapshot preserves the ordinary decision disposition');
  assert.equal(decision.chosenScore, baseline.chosenScore,
    'a descriptor-backed Proxy snapshot preserves the ordinary selected score');
  assert.deepEqual(decision.chosenAction, baseline.chosenAction,
    'a descriptor-backed Proxy snapshot preserves the ordinary chosen action');
  assert.deepEqual(decision.rankedActions, baseline.rankedActions,
    'a descriptor-backed Proxy snapshot preserves the ordinary candidate ranking');
  assert.deepEqual([fixture.owner, fixture.target], originalState,
    'descriptor detachment must not mutate caller-owned combatants');
}

console.log('Status proc duration preflight passed: invalid Stun destinations reject before mutation; non-triggers never read caller accessors; hostile Stun reflection/clone failures remain typed-unavailable through Strategic Move.');
