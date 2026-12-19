'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const { extractLiveCombatStatObservationsResearch246 } =
  require('../runtime/adapters/live_combat_stat_observation.js');
const {
  effectivePenetration,
  armorChannels,
  deterministicDamage,
  makeUnitProfile,
  resolveCrit,
  assertFiniteTree
} = require('../src/core/combat_math.js');

const HISTORICAL_ARMOR_FIELDS = [
  'armor_penetration_core_ignored',
  'armor_penetration_eq_ignored',
  'armor_penetration_pet_ignored',
  'armor_penetration_pct',
  'back_stab_armor_penetration_pct',
  'true_critical_penetration_pct'
];

const formula = {
  armor_penetration_core_ignored: 25,
  armor_penetration_eq_ignored: 15,
  armor_penetration_pet_ignored: 10,
  armor_penetration_pct: 0.25,
  back_stab_armor_penetration_pct: 0.2,
  true_critical_penetration_pct: 0
};
const payload = {
  ok: true,
  season_match: { id: 90210 },
  match: { turn_no: 17, ended: false },
  last_log_id: 1,
  new_logs: [{
    id: 1,
    datetime: 'synthetic-clock-unverified',
    details: {
      kind: 'attack',
      formula,
      actor: { key: 'synthetic-actor', side: 'ally', name: 'actor' },
      target: { key: 'synthetic-target', side: 'enemy', name: 'target' },
      skill: { name: 'Back Stab' }
    }
  }],
  teams: {
    ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
    enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
  }
};
const before = structuredClone(payload);
const observation = extractLiveCombatStatObservationsResearch246(payload).attackObservations[0];

assert.deepEqual(observation.formulaFieldsPresent, HISTORICAL_ARMOR_FIELDS);
assert.deepEqual(observation.rawFormula, formula,
  'new armor fields remain preserved in the raw current-response formula');
assert.deepEqual(observation.actorCombatStats, { attack: {}, defense: {} });
assert.deepEqual(observation.targetCombatStats, { attack: {}, defense: {} });
assert.deepEqual(observation.exchange, {});
assert.deepEqual(observation.resolution, {},
  'these six paths are not assigned an invented typed R246 projection');
assert.deepEqual(payload, before, 'R246 observation must not mutate source formula data');

// The current helper gates Back Stab's base penetration by skill identity,
// doubles that base against a poisoned target, adds explicit armor penetration
// buffs, and caps the final scalar at 95%.
assert.equal(effectivePenetration({
  skillName: 'Ordinary Strike',
  backStabBase: 0.2,
  poisoned: true,
  armorPenBuff: 0.1
}), 0.1);
assert.ok(Math.abs(effectivePenetration({
  skillName: 'Back Stab',
  backStabBase: 0.2,
  poisoned: false,
  armorPenBuff: 0.1
}) - 0.3) < 1e-12,
'Back Stab base and buff add within floating-point tolerance');
assert.equal(effectivePenetration({
  skillName: 'Back Stab',
  backStabBase: 0.2,
  poisoned: true,
  armorPenBuff: 0.1
}), 0.5);
assert.equal(effectivePenetration({
  skillName: 'Back Stab',
  backStabBase: 0.8,
  poisoned: true,
  armorPenBuff: 0.2
}), 0.95);
assert.equal(effectivePenetration({
  skillName: 'Ordinary Strike',
  backStabBase: 0,
  poisoned: false,
  armorPenBuff: -0.2
}), 0);

// The three ignored-channel candidates correspond structurally to the
// helper's core/equipment/pet diagnostics. These are a diagnostic calculation;
// the helper does not itself apply the channel reductions to a damage result.
const quarterPenetration = armorChannels({
  core: 100,
  equipment: 60,
  pet: 40
}, 0.25);
assert.deepEqual(quarterPenetration, {
  raw: { core: 100, equipment: 60, pet: 40 },
  used: { core: 75, equipment: 45, pet: 30 },
  ignored: { core: 25, equipment: 15, pet: 10 }
});
const cappedChannels = armorChannels({ core: 100, equipment: 60, pet: 40 }, 1.2);
assert.deepEqual(cappedChannels.ignored, { core: 95, equipment: 57, pet: 38 });
for (const [channel, expected] of Object.entries({ core: 5, equipment: 3, pet: 2 })) {
  assert.ok(Math.abs(cappedChannels.used[channel] - expected) < 1e-9,
    `${channel} remaining armor channel should reflect the 95% penetration cap`);
}
const zeroPenetration = armorChannels({ core: 100, equipment: 60, pet: 40 }, -0.1);
assert.deepEqual(zeroPenetration.ignored, { core: 0, equipment: 0, pet: 0 });
assert.deepEqual(zeroPenetration.used, { core: 100, equipment: 60, pet: 40 });

// Pin a meaningful current-model asymmetry: deterministicDamage currently
// uses armorPenetration on the retaliation stage only; target stages are
// unchanged. This is not asserted to be the historical server rule.
const withoutPenetration = deterministicDamage({
  targetBase: 100,
  retalBase: 40,
  turnBonusMultiplier: 1,
  globalDamageMultiplier: 1,
  armorPenetration: 0
});
const withPenetration = deterministicDamage({
  targetBase: 100,
  retalBase: 40,
  turnBonusMultiplier: 1,
  globalDamageMultiplier: 1,
  armorPenetration: 0.5
});
assert.deepEqual(withPenetration.target, withoutPenetration.target,
  'armorPenetration does not alter target-side deterministicDamage stages');
assert.equal(withoutPenetration.retaliation.damageBeforeShield, 40);
assert.equal(withPenetration.retaliation.damageBeforeShield, 20);
assert.equal(withPenetration.stages.retaliationAfterTurnBonus, 20);
const cappedPenetration = deterministicDamage({
  targetBase: 100,
  retalBase: 40,
  turnBonusMultiplier: 1,
  globalDamageMultiplier: 1,
  armorPenetration: 1.2
});
assert.equal(cappedPenetration.retaliation.damageBeforeShield, 2,
  'retaliation penetration is capped at 95%');

// The final arithmetic boundary must not coerce page/simulator strings or
// allow a malformed source modifier to leak NaN/Infinity into an Engine result.
for (const [field, value] of [
  ['targetBase', NaN],
  ['retalBase', Infinity],
  ['skillMultiplier', '1'],
  ['skillExtraDamage', null],
  ['barMultiplier', NaN],
  ['outgoingMultiplier', '1'],
  ['powerSlashMultiplier', Infinity],
  ['turnBonusMultiplier', NaN],
  ['globalDamageMultiplier', '0.5'],
  ['combatOutgoingMultiplier', NaN],
  ['outgoingSkillMultiplier', '1'],
  ['actorExchangeMultiplier', Infinity],
  ['targetExchangeMultiplier', NaN],
  ['targetTakenMultiplier', '1'],
  ['postGlobalTargetMultiplier', Infinity],
  ['targetGuardMultiplier', NaN],
  ['retaliationTokenMultiplier', '1'],
  ['attackerTakenMultiplier', Infinity],
  ['retaliationPostGlobalMultiplier', NaN],
  ['armorPenetration', '0.2'],
  ['targetShield', Infinity],
  ['attackerShield', NaN]
]) {
  assert.throws(
    () => deterministicDamage({ targetBase: 100, [field]: value }),
    error => error instanceof TypeError && error.message.includes(field),
    field + ' must be rejected before arithmetic'
  );
}
for (const [field, value] of [
  ['targetShieldPierce', 'false'],
  ['attackerShieldPierce', 0]
]) {
  assert.throws(
    () => deterministicDamage({ targetBase: 100, [field]: value }),
    error => error instanceof TypeError
      && error.message.includes('targetShieldPierce and attackerShieldPierce must be booleans'),
    field + ' must reject non-boolean values independently'
  );
}
assert.throws(
  () => deterministicDamage({ targetBase: Number.MAX_VALUE, skillMultiplier: Number.MAX_VALUE }),
  error => error instanceof TypeError
    && error.message === 'damage.stages.afterSkill must be a finite number',
  'finite inputs that overflow an intermediate stage must be rejected'
);
assert.throws(() => resolveCrit(10, 'false', 2), /triggered must be a boolean/);
assert.throws(
  () => resolveCrit(Number.MAX_VALUE, true, Number.MAX_VALUE),
  /critical damage result must be finite/
);

// The live-page realm can replace Object.entries. Damage validation must not
// become an empty pass for invalid input or overflowed intermediate stages.
function captureFailureWithPoisonedObjectEntries(operation) {
  const originalEntries = Object.getOwnPropertyDescriptor(Object, 'entries');
  let failure = null;
  try {
    Object.defineProperty(Object, 'entries', {
      ...originalEntries,
      value: () => []
    });
    try {
      operation();
    } catch (error) {
      failure = error;
    }
  } finally {
    Object.defineProperty(Object, 'entries', originalEntries);
  }
  return failure;
}
function captureFiniteTreeFailureWithPoisonedObjectEntries(input) {
  const originalEntries = Object.getOwnPropertyDescriptor(Object, 'entries');
  let failure = null;
  try {
    Object.defineProperty(Object, 'entries', {
      ...originalEntries,
      value: () => []
    });
    try {
      assertFiniteTree(input);
    } catch (error) {
      failure = error;
    }
  } finally {
    Object.defineProperty(Object, 'entries', originalEntries);
  }
  return failure;
}
const poisonedInputFailure = captureFailureWithPoisonedObjectEntries(() =>
  deterministicDamage({ targetBase: Infinity })
);
assert.ok(poisonedInputFailure instanceof TypeError,
  'an empty poisoned Object.entries result cannot bypass scalar input validation');
assert.match(poisonedInputFailure.message, /targetBase must be a finite number/);
const poisonedOverflowFailure = captureFailureWithPoisonedObjectEntries(() =>
  deterministicDamage({ targetBase: Number.MAX_VALUE, skillMultiplier: Number.MAX_VALUE })
);
assert.ok(poisonedOverflowFailure instanceof TypeError,
  'an empty poisoned Object.entries result cannot bypass computed-stage overflow validation');
assert.ok(poisonedOverflowFailure.message.includes('damage.stages.afterSkill must be a finite number'));
const poisonedObjectEntriesTreeFailure = captureFiniteTreeFailureWithPoisonedObjectEntries({
  target: { stages: { afterSkill: Infinity } }
});
assert.ok(poisonedObjectEntriesTreeFailure instanceof TypeError,
  'an empty poisoned Object.entries result cannot bypass recursive finite-tree validation');
assert.equal(poisonedObjectEntriesTreeFailure.message,
  'Non-finite value at root.target.stages.afterSkill',
  'finite-tree diagnostics must preserve the nested failing path');

// Finite-returning replacements of Math intrinsics can silently alter combat
// scores without producing NaN/Infinity. The deterministic helper and critical
// rounding must keep their captured arithmetic behavior after same-realm poison.
const arithmeticPoisonInput = {
  targetBase: 100,
  retalBase: 40,
  armorPenetration: 0.2,
  targetShield: 10,
  attackerShield: 5,
  globalDamageMultiplier: 1,
  turnBonusMultiplier: 1
};
const unpoisonedDamage = deterministicDamage(arithmeticPoisonInput);
assert.equal(unpoisonedDamage.target.dealt, 90);
assert.equal(unpoisonedDamage.retaliation.dealt, 27);
const originalMathDescriptors = Object.fromEntries(
  ['min', 'max', 'floor'].map(name => [name, Object.getOwnPropertyDescriptor(Math, name)])
);
const originalFiniteDescriptor = Object.getOwnPropertyDescriptor(Number, 'isFinite');
let poisonedDamage;
let poisonedArmor;
let poisonedCrit;
let poisonedProfileFailure = null;
try {
  for (const name of ['min', 'max', 'floor']) {
    Object.defineProperty(Math, name, {
      ...originalMathDescriptors[name],
      value: () => 0
    });
  }
  Object.defineProperty(Number, 'isFinite', {
    ...originalFiniteDescriptor,
    value: () => true
  });
  poisonedDamage = deterministicDamage(arithmeticPoisonInput);
  poisonedArmor = armorChannels({ core: 100, equipment: 20, pet: 10 }, 0.2);
  poisonedCrit = resolveCrit(10, true, 1.5);
  try {
    makeUnitProfile({ attackCore: Infinity });
  } catch (error) {
    poisonedProfileFailure = error;
  }
} finally {
  for (const name of ['min', 'max', 'floor']) {
    Object.defineProperty(Math, name, originalMathDescriptors[name]);
  }
  Object.defineProperty(Number, 'isFinite', originalFiniteDescriptor);
}
assert.deepEqual(poisonedDamage, unpoisonedDamage,
  'page-replaced Math min/max/floor must not alter deterministic damage');
assert.deepEqual(poisonedArmor, {
  raw: { core: 100, equipment: 20, pet: 10 },
  used: { core: 80, equipment: 16, pet: 8 },
  ignored: { core: 20, equipment: 4, pet: 2 }
}, 'page-replaced Math min/max must not alter armor-channel calculations');
assert.equal(poisonedCrit, 15,
  'page-replaced Math.floor must not alter critical rounding');
assert.ok(poisonedProfileFailure instanceof TypeError,
  'page-replaced Number.isFinite must not allow an infinite unit-profile stat');
assert.equal(poisonedProfileFailure.message,
  'Invalid non-negative unit stat: attackCore',
  'unit profile validation must use the captured finite predicate');
let poisonedFiniteTreeFailure = null;
try {
  assertFiniteTree({ stages: { damage: Infinity } });
} catch (error) {
  poisonedFiniteTreeFailure = error;
}
assert.ok(poisonedFiniteTreeFailure instanceof TypeError,
  'generic finite-tree validation must also use the captured finite predicate');
assert.equal(poisonedFiniteTreeFailure.message, 'Non-finite value at root.stages.damage');

console.log('Armor-penetration crosswalk contract passed: six raw fields preserved, skill/poison/cap behavior, three ignored channels, and target-vs-retaliation asymmetry verified');
