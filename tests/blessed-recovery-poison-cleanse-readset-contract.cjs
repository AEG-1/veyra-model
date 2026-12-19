'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const effects = global.__require('src/core/effects.js');

{
  const owner = { id: 'cleanse-owner-success', side: 'ally' };
  const recipient = {
    id: 'cleanse-recipient-success', side: 'ally',
    poisonTurns: 2, poisoned: true
  };
  const outcome = effects.applyBlessedRecoveryCleanseOutcome(owner, recipient, 'Poison');
  assert.equal(outcome.type, 'cleanse');
  assert.equal(outcome.actorId, owner.id);
  assert.equal(outcome.recipientId, recipient.id);
  assert.equal(outcome.removed.turns, 2);
  assert.equal(recipient.poisonTurns, 0);
  assert.equal(recipient.poisoned, false);
}

{
  const owner = { id: 'cleanse-owner-legacy', side: 'ally' };
  const recipient = effects.makeCombatant({
    id: 'cleanse-recipient-legacy', side: 'ally',
    maxHP: 1000, poisoned: true
  });
  const outcome = effects.applyBlessedRecoveryCleanseOutcome(owner, recipient, 'Poison');
  assert.deepEqual(outcome.removed, { turns: null, durationKnown: false });
  assert.deepEqual(outcome.stateAfter, {
    poisoned: false, poisonTurns: null, durationKnown: false
  });
  assert.equal(recipient.poisoned, false);
  assert.equal(Object.prototype.hasOwnProperty.call(recipient, 'poisonTurns'), false,
    'legacy-only Poison remains a Boolean observation; cleansing must not invent a duration');
}

// Legacy-only absence is trusted only for the original Engine-owned
// combatant identity. Keep this path on a plain makeCombatant() record above;
// Proxy-driven owner/recipient read-set mutations are exercised separately
// below with an explicit own Poison clock, without weakening the trust rule.

for (const mutation of ['owner identity', 'recipient side']) {
  const owner = { id: 'cleanse-owner-' + mutation, side: 'ally' };
  const recipientTarget = {
    id: 'cleanse-recipient-' + mutation, side: 'ally',
    poisonTurns: 3, poisoned: true
  };
  let mutationPublished = false;
  const recipient = new Proxy(recipientTarget, {
    set(target, key, value, receiver) {
      if (!mutationPublished && key === 'poisonTurns') {
        mutationPublished = true;
        if (mutation === 'owner identity') owner.id = 'callback-rebound-owner';
        else target.side = 'enemy';
      }
      return Reflect.set(target, key, value, receiver);
    }
  });

  assert.throws(
    () => effects.applyBlessedRecoveryCleanseOutcome(owner, recipient, 'Poison'),
    error => {
      assert.equal(error.code, 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID');
      assert.equal(error.field, 'poisonTurns|poisoned');
      assert.equal(error.reason, 'read_set_changed');
      return true;
    },
    mutation + ': callback changes to the enclosing identity read set reject the cleanse'
  );
  assert.equal(mutationPublished, true,
    mutation + ': the callback must execute during the Poison commit attempt');
  assert.equal(recipientTarget.poisonTurns, 3,
    mutation + ': Poison duration is rolled back when the enclosing read set changes');
  assert.equal(recipientTarget.poisoned, true,
    mutation + ': the compatibility flag is rolled back with the clock');
  if (mutation === 'owner identity') {
    assert.equal(owner.id, 'callback-rebound-owner',
      'caller-published identity changes are preserved rather than rolled back');
  } else {
    assert.equal(recipientTarget.side, 'enemy',
      'caller-published recipient-side changes are preserved rather than rolled back');
  }
}

process.stdout.write('Blessed Recovery Poison cleanse read-set contract passed\\n');
