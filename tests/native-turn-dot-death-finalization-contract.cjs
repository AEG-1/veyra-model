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
  const roster = [actor];

  const killed = lifecycle.prepareActorTurn(roster, actor.id);
  assert.equal(killed.skip, true);
  assert.equal(killed.skipReason, 'killed_by_owner_turn_dot');
  assert.equal(actor.alive, false);
  assert.equal(actor.hp, 0);
  assert.equal(killed.ownerTurnFinalized, true);
  assert.equal(killed.ownerTurnEnd.dotDurationClock, 'recipient_owner_turn_end');
  assert.equal(killed.ownerTurnEnd.dotDurationBefore.poisonTurns, 1);
  assert.equal(killed.ownerTurnEnd.dotDurationAfter.poisonTurns, 0);
  assert.equal(actor.poisonTurns, 0);
  assert.equal(actor.poisoned, false);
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

console.log('Native owner-start death finalization contract passed.');
