'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const { effects, nativeTurnPreparation } = api;
const lifecycle = nativeTurnPreparation.createNativeTurnLifecycle();

// A living actor enters owner-start with one Poison turn and insufficient HP
// to survive its tick. The turn is skipped, but its owner-end boundary must
// still run before the scheduler can grant that actor a later Revive action.
{
  const actor = effects.makeCombatant({
    id: 'r560-dot-killed-owner',
    side: 'ally',
    class: 'Paladin',
    hp: 5,
    maxHP: 1000,
    shield: 0
  });
  effects.addPoison(actor, 1);
  // Poison is first in the maintained target-owned DoT order and kills this
  // actor before Burn or Bleed can tick. Their owner-turn clocks still end
  // with the skipped turn and must not survive into a same-cycle Revive.
  effects.addBurn(actor, 1);
  effects.addBleed(actor, 1, 1);
  const roster = [actor];

  const killed = lifecycle.prepareActorTurn(roster, actor.id);
  assert.equal(killed.skip, true);
  assert.equal(killed.skipReason, 'killed_by_owner_turn_dot');
  const ownerStartDotEvents = killed.events.filter(event =>
    ['poison_tick', 'burn_tick', 'bleed_tick'].includes(event.tag)
  );
  assert.deepEqual(ownerStartDotEvents.map(event => event.tag), ['poison_tick'],
    'a lethal Poison tick stops later Burn and Bleed ticks in the same owner-start sequence');
  assert.equal(ownerStartDotEvents[0].dealt, 5);
  assert.equal(ownerStartDotEvents[0].killed, true);
  assert.equal(actor.alive, false);
  assert.equal(actor.hp, 0);
  assert.equal(killed.ownerTurnFinalized, true);
  assert.equal(killed.ownerTurnEnd.dotDurationClock, 'recipient_owner_turn_end');
  assert.deepEqual(killed.ownerTurnEnd.dotDurationBefore, {
    poisonTurns: 1, burnTurns: 1, bleedTurns: 1, bleedStacks: 1
  });
  assert.deepEqual(killed.ownerTurnEnd.dotDurationAfter, {
    poisonTurns: 0, burnTurns: 0, bleedTurns: 0, bleedStacks: 0
  });
  assert.equal(actor.poisonTurns, 0);
  assert.equal(actor.poisoned, false);
  assert.equal(actor.burnTurns, 0);
  assert.equal(actor.burnDamagePenaltyActive, false);
  assert.equal(actor.burnActionPending, false);
  assert.equal(actor.bleedTurns, 0);
  assert.equal(actor.bleedStacks, 0);
  assert.equal(actor.dotOwnerStartTicksApplied, false,
    'a skipped owner turn must not retain its one-shot owner-start marker');
  assert.deepEqual(killed.statusPhaseOrder.slice(-2),
    ['target_owned_dots', 'owner_turn_end']);

  // This matches the scheduler's same-cycle Revive re-entry: a teammate
  // restores the past-slot actor, then preparation runs for its bonus action.
  const revived = effects.reviveUnit(actor);
  assert.equal(revived.revived, true);
  assert.equal(actor.alive, true);
  assert.equal(actor.reviveShieldTurns, 1);
  const resumed = lifecycle.prepareActorTurn(roster, actor.id, {
    immediateTurnGrant: {
      kind: 'revive',
      sourceActorId: 'r560-reviver',
      actorId: actor.id,
      cycleEligibleBeforeGrant: true
    }
  });
  assert.equal(resumed.skip, false,
    'a Revive-granted actor must not inherit the dead turn\'s owner-start marker');
  assert.equal(resumed.ownerTurnFinalized, false);
  assert.equal(resumed.ownerTurnEndRequired, true);
  assert.equal(actor.dotOwnerStartTicksApplied, true);
  assert.equal(actor.poisonTurns, 0);

  const finalized = lifecycle.finalizeActorTurn(roster, actor.id);
  assert.equal(finalized.finalized, true);
  assert.equal(actor.dotOwnerStartTicksApplied, false);
  assert.equal(actor.reviveShieldTurns, 0);
  assert.equal(actor.reviveShieldAmount, 0);
  assert.equal(actor.shield, 0);
}




// Poison may leave the actor alive for Burn, but a lethal Burn must stop
// the later Bleed tick. All three durations still expire at the skipped
// owner-turn end; no second death tick is emitted after liveness becomes false.
{
  const actor = effects.makeCombatant({
    id: 'r560-burn-killed-owner-before-bleed',
    side: 'ally',
    class: 'Warrior',
    hp: 20,
    maxHP: 1000,
    shield: 0
  });
  effects.addPoison(actor, 1);
  effects.addBurn(actor, 1);
  effects.addBleed(actor, 1, 1);

  const killed = lifecycle.prepareActorTurn([actor], actor.id);
  assert.equal(killed.skip, true);
  assert.equal(killed.skipReason, 'killed_by_owner_turn_dot');
  assert.equal(actor.alive, false);
  assert.equal(actor.hp, 0);
  const ownerStartDotEvents = killed.events.filter(event =>
    ['poison_tick', 'burn_tick', 'bleed_tick'].includes(event.tag)
  );
  assert.deepEqual(ownerStartDotEvents.map(event => event.tag),
    ['poison_tick', 'burn_tick'],
    'the Poison tick leaves 10 HP for Burn; lethal Burn suppresses the final Bleed tick');
  assert.deepEqual(ownerStartDotEvents.map(event => [
    event.hpBefore, event.hpAfter, event.dealt, event.killed
  ]), [
    [20, 10, 10, false],
    [10, 0, 10, true]
  ]);
  assert.deepEqual(killed.ownerTurnEnd.dotDurationBefore, {
    poisonTurns: 1, burnTurns: 1, bleedTurns: 1, bleedStacks: 1
  });
  assert.deepEqual(killed.ownerTurnEnd.dotDurationAfter, {
    poisonTurns: 0, burnTurns: 0, bleedTurns: 0, bleedStacks: 0
  });
}

// Frostfire is the first target-owned DoT in the maintained owner-start order.
// A lethal Frostfire tick must suppress all later Poison/Burn/Bleed damage, while
// the skipped recipient turn still finalizes those later clocks exactly once.
// The explicit Frostfire total is a synthetic Engine input, not a source formula.
{
  const actor = effects.makeCombatant({
    id: 'r580-frostfire-killed-owner',
    side: 'ally',
    class: 'Paladin',
    hp: 40,
    maxHP: 1000,
    shield: 0
  });
  effects.addFrostfire(actor, 100, 2);
  effects.addPoison(actor, 1);
  effects.addBurn(actor, 1);
  effects.addBleed(actor, 1, 1);

  const killed = lifecycle.prepareActorTurn([actor], actor.id);
  assert.equal(killed.skip, true);
  assert.equal(killed.skipReason, 'killed_by_owner_turn_dot');
  const ownerStartDotEvents = killed.events.filter(event =>
    ['frostfire_tick', 'poison_tick', 'burn_tick', 'bleed_tick'].includes(event.tag));
  assert.deepEqual(ownerStartDotEvents.map(event => event.tag), ['frostfire_tick'],
    'lethal first-position Frostfire suppresses all later target-owned DoT damage');
  assert.equal(ownerStartDotEvents[0].dealt, 40);
  assert.equal(ownerStartDotEvents[0].killed, true);
  assert.equal(actor.alive, false);
  assert.equal(actor.hp, 0);
  assert.equal(killed.ownerTurnFinalized, true);
  assert.deepEqual(killed.ownerTurnEnd.dotDurationBefore, {
    poisonTurns: 1, burnTurns: 1, bleedTurns: 1, bleedStacks: 1
  });
  assert.deepEqual(killed.ownerTurnEnd.dotDurationAfter, {
    poisonTurns: 0, burnTurns: 0, bleedTurns: 0, bleedStacks: 0
  });
  assert.equal(actor.poisonTurns, 0);
  assert.equal(actor.poisoned, false);
  assert.equal(actor.burnTurns, 0);
  assert.equal(actor.burnDamagePenaltyActive, false);
  assert.equal(actor.burnActionPending, false);
  assert.equal(actor.bleedTurns, 0);
  assert.equal(actor.bleedStacks, 0);
  assert.equal(actor.dotOwnerStartTicksApplied, false,
    'Frostfire lethal finalization must not leak the skipped-turn phase marker');
  assert.deepEqual(killed.statusPhaseOrder.slice(-2),
    ['target_owned_dots', 'owner_turn_end']);
}

// Bleed is the final target-owned DoT in the maintained owner-start order.
// A lethal final tick still has to finalize its paired stack/duration clock at
// owner-turn end; there are no later DoT ticks to hide an incomplete cleanup.
{
  const actor = effects.makeCombatant({
    id: 'r580-bleed-killed-owner',
    side: 'ally',
    class: 'Warrior',
    hp: 30,
    maxHP: 1000,
    shield: 0
  });
  effects.addBleed(actor, 3, 1);

  const killed = lifecycle.prepareActorTurn([actor], actor.id);
  assert.equal(killed.skip, true);
  assert.equal(killed.skipReason, 'killed_by_owner_turn_dot');
  const ownerStartDotEvents = killed.events.filter(event =>
    ['frostfire_tick', 'poison_tick', 'burn_tick', 'bleed_tick'].includes(event.tag));
  assert.deepEqual(ownerStartDotEvents.map(event => event.tag), ['bleed_tick'],
    'the final Bleed tick is the sole target-owned DoT and is lethal');
  assert.deepEqual(ownerStartDotEvents.map(event => [
    event.hpBefore, event.hpAfter, event.dealt, event.killed
  ]), [[30, 0, 30, true]]);
  assert.equal(actor.alive, false);
  assert.equal(actor.hp, 0);
  assert.equal(killed.ownerTurnFinalized, true);
  assert.deepEqual(killed.ownerTurnEnd.dotDurationBefore, {
    poisonTurns: 0, burnTurns: 0, bleedTurns: 1, bleedStacks: 3
  });
  assert.deepEqual(killed.ownerTurnEnd.dotDurationAfter, {
    poisonTurns: 0, burnTurns: 0, bleedTurns: 0, bleedStacks: 0
  });
  assert.equal(actor.bleedTurns, 0);
  assert.equal(actor.bleedStacks, 0,
    'the final lethal Bleed tick must not leave a stale stack count after the skipped turn');
  assert.equal(actor.dotOwnerStartTicksApplied, false);
  assert.deepEqual(killed.statusPhaseOrder.slice(-2),
    ['target_owned_dots', 'owner_turn_end']);
}

// Exercise the same lifecycle through the maintained cycle-frozen scheduler.
// The dead actor is skipped at its earlier slot, then an explicit same-cycle
// Revive from a later ally must grant the past-slot recipient one immediate
// action without replaying the already-finalized dead turn.
{
  const victimId = 'r560-scheduler-dot-victim';
  const reviverId = 'r560-scheduler-reviver';
  const allies = [
    effects.makeCombatant({ id: victimId, side: 'ally', class: 'Paladin', hp: 5, maxHP: 1000, shield: 0 }),
    effects.makeCombatant({ id: reviverId, side: 'ally', class: 'Cleric', hp: 1000, maxHP: 1000, shield: 0 }),
    ...['ally-3', 'ally-4', 'ally-5'].map(id =>
      effects.makeCombatant({ id: 'r560-scheduler-' + id, side: 'ally', class: 'Paladin', hp: 1000, maxHP: 1000, shield: 0 }))
  ];
  const enemies = ['enemy-1', 'enemy-2', 'enemy-3', 'enemy-4', 'enemy-5'].map(id =>
    effects.makeCombatant({ id: 'r560-scheduler-' + id, side: 'enemy', class: 'Archer', hp: 1000, maxHP: 1000, shield: 0 }));
  const roster = [...allies, ...enemies];
  const order = roster.map(unit => unit.id);
  const victim = roster.find(unit => unit.id === victimId);
  effects.addPoison(victim, 1);

  const schedulerLifecycle = nativeTurnPreparation.createNativeTurnLifecycle();
  const legalActionContexts = [];
  const turnProvider = api.turnScheduler.createInterleavedTurnProvider({
    order,
    cycleEligibility: 'cycle_frozen',
    initialActorId: victimId,
    initialCycleEligibleActorIds: order,
    prepareActorTurn: schedulerLifecycle.prepareActorTurn,
    legalActionsProvider(_preparedRoster, actorId, context) {
      legalActionContexts.push({ actorId, immediateTurnGrant: context.immediateTurnGrant || null });
      return [{ actorId, skill: 'Attack', kind: 'atk', targetId: enemies[0].id }];
    }
  });
  const initialSchedulerState = turnProvider.initializeState(roster, {});
  const firstDecision = turnProvider(roster, { schedulerState: initialSchedulerState });
  assert.equal(firstDecision.actorId, reviverId,
    'the scheduler must advance past the actor killed during owner-start preparation');
  assert.ok(firstDecision.skippedActorIds.includes(victimId));
  const deadAfterSkip = firstDecision.preparedState.find(unit => unit.id === victimId);
  assert.equal(deadAfterSkip.alive, false);
  assert.equal(deadAfterSkip.dotOwnerStartTicksApplied, false,
    'the scheduler must retain the owner-end marker reset in preparedState');
  assert.equal(deadAfterSkip.poisonTurns, 0);
  assert.equal(firstDecision.schedulerState.currentActorId, reviverId);

  const revive = effects.reviveUnit(deadAfterSkip);
  assert.equal(revive.revived, true);
  const reviveDecision = turnProvider(firstDecision.preparedState, {
    schedulerState: firstDecision.schedulerState,
    lastAction: {
      actorId: reviverId,
      kind: 'revive',
      skill: 'Revive',
      targetId: victimId
    }
  });
  assert.equal(reviveDecision.actorId, victimId,
    'the same-cycle past-slot Revive must re-enter the skipped actor as the immediate decision owner');
  assert.equal(reviveDecision.schedulerState.pendingTurnGrant.kind, 'revive_immediate');
  assert.equal(reviveDecision.schedulerState.pendingTurnGrant.actorId, victimId);
  const revivedPreparedActor = reviveDecision.preparedState.find(unit => unit.id === victimId);
  assert.equal(revivedPreparedActor.alive, true);
  assert.equal(revivedPreparedActor.dotOwnerStartTicksApplied, true,
    'the Revive-granted action must begin a new owner-start phase');
  assert.equal(revivedPreparedActor.poisonTurns, 0);
  const grantContext = legalActionContexts[legalActionContexts.length - 1];
  assert.equal(grantContext.actorId, victimId);
  assert.deepEqual(grantContext.immediateTurnGrant, {
    kind: 'revive',
    sourceActorId: reviverId,
    actorId: victimId,
    cycleEligibleBeforeGrant: true
  });

  const finalization = schedulerLifecycle.finalizeActorTurn(reviveDecision.preparedState, victimId);
  assert.equal(finalization.finalized, true);
  assert.equal(revivedPreparedActor.dotOwnerStartTicksApplied, false);
  assert.equal(revivedPreparedActor.reviveShieldTurns, 0);
  assert.equal(revivedPreparedActor.reviveShieldAmount, 0);
  assert.equal(revivedPreparedActor.shield, 0);
}

console.log('Native owner-start death finalization contract passed.');
