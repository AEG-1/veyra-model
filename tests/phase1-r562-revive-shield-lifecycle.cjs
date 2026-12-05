'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R189 = require('../data/nonultimate_no_advanced_resource_readiness_rules_research189.json');
const skillBook = require('../data/skill_book.json');

assert.equal(R189.skills.Revive.tokenCost, 10);
assert.equal(R189.skills.Revive.advancedResourceFormulaFields, false);
assert.equal(R189.skills.Revive.matchingAdvancedResourceEvents, 0);
assert.equal(R189.runtimeContract.resourceReadiness, 'not_applicable');
assert.equal(R189.runtimeContract.resourceTransition, 'must be explicitly null');
assert.ok(skillBook.kits.Cleric.includes('Revive'));

function makeDefeated(id, extra = {}) {
  return api.effects.makeCombatant({
    id,
    side: 'ally',
    class: 'Cleric',
    maxHP: 100,
    hp: 0,
    shield: 0,
    resource: 0,
    resourceMax: 100,
    tokens: 100,
    tokensMax: 100,
    ...extra
  });
}

function revive(target) {
  return api.effects.reviveUnit(target, { source: 'Revive' });
}

// Exact grant and recipient-owned expiry: the captured one-full-turn clock
// removes the remaining Revive layer at the recipient's owner-turn end.
const fresh = makeDefeated('r562-fresh-revive');
const grant = revive(fresh);
assert.deepEqual({
  revived: grant.revived,
  hpAdded: grant.hpAdded,
  shieldAdded: grant.shieldAdded,
  hpRate: grant.hpRate,
  shieldRate: grant.shieldRate,
  shieldDurationFullTurns: grant.shieldDurationFullTurns,
  expiryClock: grant.expiryClock
}, {
  revived: true,
  hpAdded: 10,
  shieldAdded: 10,
  hpRate: 0.10,
  shieldRate: 0.10,
  shieldDurationFullTurns: 1,
  expiryClock: 'recipient_owner_turn'
});
assert.equal(fresh.hp, 10);
assert.equal(fresh.alive, true);
assert.equal(fresh.shield, 10);
assert.equal(fresh.reviveShieldAmount, 10);
assert.equal(fresh.reviveShieldTurns, 1);
const freshEnd = api.effects.advanceOwnerTurn(fresh);
assert.equal(freshEnd.reviveShieldExpired, 10);
assert.equal(fresh.shield, 0);
assert.equal(fresh.reviveShieldAmount, 0);
assert.equal(fresh.reviveShieldTurns, 0);

// Depleting the shield does not prematurely end its one-recipient-turn clock.
// The empty clock expires for zero residual at owner-turn end.
const depleted = makeDefeated('r562-depleted-revive');
revive(depleted);
const absorbed = api.effects.applyDamage(depleted, 10, { source: 'r562-deplete', tag: 'shield_test' });
assert.equal(absorbed.blocked, 10);
assert.equal(absorbed.dealt, 0);
assert.equal(depleted.hp, 10);
assert.equal(depleted.shield, 0);
assert.equal(depleted.reviveShieldAmount, 0);
assert.equal(depleted.reviveShieldTurns, 1);
const depletedEnd = api.effects.advanceOwnerTurn(depleted);
assert.equal(depletedEnd.reviveShieldExpired, 0);
assert.equal(depleted.reviveShieldTurns, 0);
assert.equal(depleted.reviveShieldAmount, 0);
assert.equal(depleted.shield, 0);
// After the empty clock expires, a second death/revive cycle is accepted.
api.effects.applyDamage(depleted, 10, { ignoreShield: true, source: 'r562-second-death', tag: 'death_test' });
assert.equal(depleted.alive, false);
const secondGrant = revive(depleted);
assert.equal(secondGrant.revived, true);
assert.equal(depleted.hp, 10);
assert.equal(depleted.shield, 10);
assert.equal(depleted.reviveShieldTurns, 1);

// A fresh shield with positive isolated residual is retired on a shield-
// bypassing lethal hit, as supported by the source audit's captured cases.
const isolatedDeath = makeDefeated('r562-isolated-death');
revive(isolatedDeath);
const lethal = api.effects.applyDamage(isolatedDeath, 10, {
  ignoreShield: true, source: 'r562-piercing-lethal', tag: 'death_test'
});
assert.equal(lethal.killed, true);
assert.equal(isolatedDeath.alive, false);
assert.equal(lethal.reviveShieldClockClearedOnDeath, true);
assert.equal(lethal.reviveShieldLayerClearedOnDeath, true);
assert.equal(lethal.reviveShieldAmountClearedOnDeath, 10);
assert.equal(lethal.reviveShieldDeathCleanupUnresolved, false);
assert.equal(isolatedDeath.shield, 0);
assert.equal(isolatedDeath.reviveShieldAmount, 0);
assert.equal(isolatedDeath.reviveShieldTurns, 0);
assert.equal(revive(isolatedDeath).revived, true,
  'captured isolated positive residual permits a fresh Revive before the dead recipient has another owner turn');

// A generic overlapping residual is not silently allocated to Revive. Death
// cleanup preserves the unknown layer and the recipient owner-end refuses to
// decrement the Revive clock until the mixed ledger is resolved.
const overlapped = makeDefeated('r562-overlapped-death');
revive(overlapped);
overlapped.shield += 5; // explicitly synthetic generic residual beyond Revive's 10
const overlappedLethal = api.effects.applyDamage(overlapped, 10, {
  ignoreShield: true, source: 'r562-overlap-piercing-lethal', tag: 'death_test'
});
assert.equal(overlappedLethal.killed, true);
assert.equal(overlappedLethal.reviveShieldClockClearedOnDeath, false);
assert.equal(overlappedLethal.reviveShieldLayerClearedOnDeath, false);
assert.equal(overlappedLethal.reviveShieldDeathCleanupUnresolved, true);
assert.equal(overlapped.shield, 15);
assert.equal(overlapped.reviveShieldAmount, 10);
assert.equal(overlapped.reviveShieldTurns, 1);
const beforeOverlapEnd = {
  hp: overlapped.hp,
  shield: overlapped.shield,
  reviveShieldAmount: overlapped.reviveShieldAmount,
  reviveShieldTurns: overlapped.reviveShieldTurns,
  poisonTurns: overlapped.poisonTurns,
  burnTurns: overlapped.burnTurns,
  bleedTurns: overlapped.bleedTurns
};
assert.throws(() => api.effects.advanceOwnerTurn(overlapped),
  error => error?.code === 'STRATEGY_REVIVE_SHIELD_LAYER_OVERLAP_UNRESOLVED');
assert.deepEqual({
  hp: overlapped.hp,
  shield: overlapped.shield,
  reviveShieldAmount: overlapped.reviveShieldAmount,
  reviveShieldTurns: overlapped.reviveShieldTurns,
  poisonTurns: overlapped.poisonTurns,
  burnTurns: overlapped.burnTurns,
  bleedTurns: overlapped.bleedTurns
}, beforeOverlapEnd);

// Imported dead state with a depleted but still-active prior Revive clock is
// rejected rather than receiving a guessed refresh duration.
const depletedPriorClock = makeDefeated('r562-depleted-prior-clock', {
  reviveShieldAmount: 0,
  reviveShieldTurns: 1
});
assert.throws(() => revive(depletedPriorClock),
  error => error?.code === 'STRATEGY_REVIVE_REGRANT_UNRESOLVED');
assert.equal(depletedPriorClock.hp, 0);
assert.equal(depletedPriorClock.alive, false);
assert.equal(depletedPriorClock.reviveShieldTurns, 1);

console.log('R562 Revive lifecycle passed: exact 10% HP/shield grant, one recipient-owner-turn expiry, depleted-clock retention, isolated death cleanup, overlap quarantine and refresh rejection; R189 resourceTransition remains null; Tier 1 only');
