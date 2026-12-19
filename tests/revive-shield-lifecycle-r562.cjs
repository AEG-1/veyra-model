'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const research = require('../data/nonultimate_no_advanced_resource_readiness_rules_research189.json');
const skillBook = require('../data/skill_book.json');

// R189 establishes Revive's token cost and non-advanced-resource boundary;
// it does not establish the separate shield lifecycle asserted below.
assert.equal(research.skills.Revive.tokenCost, 10);
assert.equal(research.skills.Revive.advancedResourceFormulaFields, false);
assert.equal(research.skills.Revive.matchingAdvancedResourceEvents, 0);
assert.equal(research.runtimeContract.resourceReadiness, 'not_applicable');
assert.equal(research.runtimeContract.resourceTransition, 'must be explicitly null');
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

// A fresh Revive grants the captured 10% HP and isolated 10% shield, with a
// one-full-turn expiry clock owned by the recipient rather than the applier.
{
  const recipient = makeDefeated('r562-fresh-revive');
  const grant = revive(recipient);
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
  assert.equal(recipient.hp, 10);
  assert.equal(recipient.alive, true);
  assert.equal(recipient.shield, 10);
  assert.equal(recipient.reviveShieldAmount, 10);
  assert.equal(recipient.reviveShieldTurns, 1);

  const end = api.effects.advanceOwnerTurn(recipient);
  assert.equal(end.reviveShieldExpired, 10);
  assert.equal(recipient.shield, 0);
  assert.equal(recipient.reviveShieldAmount, 0);
  assert.equal(recipient.reviveShieldTurns, 0);
}

// Damage can deplete the shield without ending the recipient-owned clock.
// The empty clock expires at that recipient's owner-turn end; after that a
// second defeated-state transition may receive a fresh Revive.
{
  const recipient = makeDefeated('r562-depleted-revive');
  revive(recipient);
  const absorbed = api.effects.applyDamage(recipient, 10, {
    source: 'r562-deplete',
    tag: 'shield_test'
  });
  assert.equal(absorbed.blocked, 10);
  assert.equal(absorbed.dealt, 0);
  assert.equal(recipient.hp, 10);
  assert.equal(recipient.shield, 0);
  assert.equal(recipient.reviveShieldAmount, 0);
  assert.equal(recipient.reviveShieldTurns, 1);

  const end = api.effects.advanceOwnerTurn(recipient);
  assert.equal(end.reviveShieldExpired, 0);
  assert.equal(recipient.reviveShieldTurns, 0);
  assert.equal(recipient.reviveShieldAmount, 0);
  assert.equal(recipient.shield, 0);

  api.effects.applyDamage(recipient, 10, {
    ignoreShield: true,
    source: 'r562-second-death',
    tag: 'death_test'
  });
  assert.equal(recipient.alive, false);
  const secondGrant = revive(recipient);
  assert.equal(secondGrant.revived, true);
  assert.equal(recipient.hp, 10);
  assert.equal(recipient.shield, 10);
  assert.equal(recipient.reviveShieldTurns, 1);
}

// A fresh isolated Revive layer is fully attributable on lethal shield-bypass
// death. Its clock/layer are retired, so a new Revive is not forced to wait for
// an owner turn that cannot occur while the recipient is dead.
{
  const recipient = makeDefeated('r562-isolated-death');
  revive(recipient);
  const lethal = api.effects.applyDamage(recipient, 10, {
    ignoreShield: true,
    source: 'r562-piercing-lethal',
    tag: 'death_test'
  });
  assert.equal(lethal.killed, true);
  assert.equal(recipient.alive, false);
  assert.equal(lethal.reviveShieldClockClearedOnDeath, true);
  assert.equal(lethal.reviveShieldLayerClearedOnDeath, true);
  assert.equal(lethal.reviveShieldAmountClearedOnDeath, 10);
  assert.equal(lethal.reviveShieldDeathCleanupUnresolved, false);
  assert.equal(recipient.shield, 0);
  assert.equal(recipient.reviveShieldAmount, 0);
  assert.equal(recipient.reviveShieldTurns, 0);
  assert.equal(revive(recipient).revived, true);
}

// A generic residual must not be silently assigned to the Revive layer. Death
// cleanup preserves both amounts and marks allocation unresolved; owner-turn
// expiry then fails before mutating any clocks or participant state.
{
  const recipient = makeDefeated('r562-overlapped-death');
  revive(recipient);
  // Deliberate synthetic generic residual: no source/chronology is inferred.
  recipient.shield += 5;
  const lethal = api.effects.applyDamage(recipient, 10, {
    ignoreShield: true,
    source: 'r562-overlap-piercing-lethal',
    tag: 'death_test'
  });
  assert.equal(lethal.killed, true);
  assert.equal(lethal.reviveShieldClockClearedOnDeath, false);
  assert.equal(lethal.reviveShieldLayerClearedOnDeath, false);
  assert.equal(lethal.reviveShieldDeathCleanupUnresolved, true);
  assert.equal(recipient.shield, 15);
  assert.equal(recipient.reviveShieldAmount, 10);
  assert.equal(recipient.reviveShieldTurns, 1);

  const before = {
    hp: recipient.hp,
    alive: recipient.alive,
    shield: recipient.shield,
    reviveShieldAmount: recipient.reviveShieldAmount,
    reviveShieldTurns: recipient.reviveShieldTurns,
    poisonTurns: recipient.poisonTurns,
    burnTurns: recipient.burnTurns,
    bleedTurns: recipient.bleedTurns
  };
  assert.throws(() => api.effects.advanceOwnerTurn(recipient),
    error => error?.code === 'STRATEGY_REVIVE_SHIELD_LAYER_OVERLAP_UNRESOLVED');
  assert.deepEqual({
    hp: recipient.hp,
    alive: recipient.alive,
    shield: recipient.shield,
    reviveShieldAmount: recipient.reviveShieldAmount,
    reviveShieldTurns: recipient.reviveShieldTurns,
    poisonTurns: recipient.poisonTurns,
    burnTurns: recipient.burnTurns,
    bleedTurns: recipient.bleedTurns
  }, before);
}

// A depleted prior clock is still active until its recipient-turn boundary.
// Regrant semantics are unknown, so refuse rather than reset the clock.
{
  const recipient = makeDefeated('r562-depleted-prior-clock', {
    reviveShieldAmount: 0,
    reviveShieldTurns: 1
  });
  const before = structuredClone(recipient);
  assert.throws(() => revive(recipient),
    error => error?.code === 'STRATEGY_REVIVE_REGRANT_UNRESOLVED');
  assert.deepEqual(recipient, before);
}

// An unrelated pre-existing generic shield is also not consumed, replaced or
// re-labelled as a Revive layer during grant.
{
  const recipient = makeDefeated('r562-preexisting-shield', { shield: 5 });
  const before = structuredClone(recipient);
  assert.throws(() => revive(recipient),
    error => error?.code === 'STRATEGY_REVIVE_PREEXISTING_SHIELD_UNRESOLVED');
  assert.deepEqual(recipient, before);
}

console.log('R562 Revive lifecycle contract passed: 10% grant, recipient-owned expiry, depleted-clock retention, isolated death cleanup, overlap quarantine and fail-closed regrant; R189 resourceTransition remains null.');
