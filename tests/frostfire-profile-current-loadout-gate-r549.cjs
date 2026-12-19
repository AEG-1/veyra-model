'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Load the canonical modular helper using the same module-path convention as
// the deterministic Engine builder; this test reads only the pinned reference.
global.__require = modulePath => require(path.join(__dirname, '..', modulePath));

const {
  observedFrostfireRate,
  requireCurrentLoadoutConfirmation,
  runtimeFrostfireRate,
  historicalFrostfireRateCandidates,
  historicalAegisEventRateCandidates
} = require('../src/core/frostfire_profiles.js');

const historical = observedFrostfireRate('12484');
assert.equal(historical.status, 'resolved');
assert.equal(historical.rate, 0.08);
assert.equal(historical.historical, true);
assert.equal(historical.currentLoadoutConfirmed, false);

// Research callers can inspect the historical observation, but the runtime
// adapter withholds the rate unless the current loadout is affirmatively true.
const runtime = runtimeFrostfireRate('12484');
assert.equal(runtime.status, 'historical_profile_not_currently_confirmed');
assert.equal(runtime.historical, true);
assert.equal(runtime.currentLoadoutConfirmed, false);
assert.equal(Object.hasOwn(runtime, 'rate'), false);

// The gate is strict: truthy/malformed markers do not promote historical data.
const malformedConfirmation = requireCurrentLoadoutConfirmation({
  ...historical,
  currentLoadoutConfirmed: 1
});
assert.equal(malformedConfirmation.status, 'historical_profile_not_currently_confirmed');
assert.equal(Object.hasOwn(malformedConfirmation, 'rate'), false);

// A positively confirmed profile remains usable; this exercises the one
// affirmative path without claiming that the pinned historical corpus has it.
const currentConfirmed = requireCurrentLoadoutConfirmation({
  ...historical,
  currentLoadoutConfirmed: true
});
assert.equal(currentConfirmed.status, 'resolved');
assert.equal(currentConfirmed.rate, 0.08);
assert.equal(currentConfirmed.currentLoadoutConfirmed, true);

// The simulator can use distinct historical per-unit rates as unweighted
// sensitivity alternatives, without turning them into current-loadout truth.
const historicalCandidates = historicalFrostfireRateCandidates();
assert.deepEqual(historicalCandidates.rates, [0.06, 0.08, 0.10, 0.12, 0.15]);
assert.equal(historicalCandidates.resolvedUnitCount, 361);
assert.equal(historicalCandidates.historical, true);
assert.equal(historicalCandidates.currentLoadoutConfirmed, false);

const historicalAegisCandidates = historicalAegisEventRateCandidates();
assert.equal(historicalAegisCandidates.status, 'resolved_historical_candidates');
assert.deepEqual(historicalAegisCandidates.rates, [0.06, 0.08, 0.10, 0.12, 0.15]);
assert.equal(historicalAegisCandidates.matchedApplicationCount, 138);
assert.equal(historicalAegisCandidates.rateBasis, 'subtractive_aegis_recipient_hp_damage_denominator');
assert.equal(historicalAegisCandidates.applicationFormula,
  'floor(target_damage_dealt * unit_rate) for non-Aegis; floor((target_damage_dealt - aegis_redirected_protector_post_shield_hp_damage) * unit_rate) for Aegis');
assert.equal(historicalAegisCandidates.recipientDamageFormula,
  'target_damage_dealt - single numeric Aegis redirected damage value; capture message labels the latter as damage delivered to the protector');
assert.equal(historicalAegisCandidates.rateBasis, 'subtractive_aegis_recipient_hp_damage_denominator');
assert.equal(historicalAegisCandidates.applicationFormula,
  'floor(target_damage_dealt * unit_rate) for non-Aegis; floor((target_damage_dealt - aegis_redirected_protector_post_shield_hp_damage) * unit_rate) for Aegis');
assert.equal(historicalAegisCandidates.recipientDamageFormula,
  'target_damage_dealt - single numeric Aegis redirected damage value; capture message labels the latter as damage delivered to the protector');
assert.equal(historicalAegisCandidates.historical, true);
assert.equal(historicalAegisCandidates.currentLoadoutConfirmed, false);
assert.equal(historicalAegisCandidates.probabilitiesAssigned, false);
assert.equal(historicalAegisCandidates.formulaStageConfirmed, false);

// The research-only candidate helper may run after live source descriptor
// callbacks. Its own Object/Number/Array intrinsics must therefore be captured
// at module load rather than re-dispatched through page-replaced built-ins.
{
  const originals = {
    objectKeys: Object.getOwnPropertyDescriptor(Object, 'keys'),
    numberFinite: Object.getOwnPropertyDescriptor(Number, 'isFinite'),
    arraySort: Object.getOwnPropertyDescriptor(Array.prototype, 'sort'),
    objectFreeze: Object.getOwnPropertyDescriptor(Object, 'freeze')
  };
  const calls = { objectKeys: 0, numberFinite: 0, arraySort: 0, objectFreeze: 0 };
  let result;
  let aegisResult;
  try {
    Object.defineProperty(Object, 'keys', {
      ...originals.objectKeys,
      value() {
        calls.objectKeys += 1;
        throw new Error('Frostfire profile helper must use captured Object.keys');
      }
    });
    Object.defineProperty(Number, 'isFinite', {
      ...originals.numberFinite,
      value() {
        calls.numberFinite += 1;
        throw new Error('Frostfire profile helper must use captured Number.isFinite');
      }
    });
    Object.defineProperty(Array.prototype, 'sort', {
      ...originals.arraySort,
      value() {
        calls.arraySort += 1;
        throw new Error('Frostfire profile helper must not dispatch through Array.prototype.sort');
      }
    });
    Object.defineProperty(Object, 'freeze', {
      ...originals.objectFreeze,
      value() {
        calls.objectFreeze += 1;
        throw new Error('Frostfire profile helper must use captured Object.freeze');
      }
    });
    result = historicalFrostfireRateCandidates();
    aegisResult = historicalAegisEventRateCandidates();
  } finally {
    Object.defineProperty(Object, 'keys', originals.objectKeys);
    Object.defineProperty(Number, 'isFinite', originals.numberFinite);
    Object.defineProperty(Array.prototype, 'sort', originals.arraySort);
    Object.defineProperty(Object, 'freeze', originals.objectFreeze);
  }
  assert.deepEqual(calls, {
    objectKeys: 0, numberFinite: 0, arraySort: 0, objectFreeze: 0
  }, 'historical rate materialization must not dispatch through page-replaced profile intrinsics');
  assert.deepEqual(aegisResult.rates, [0.06, 0.08, 0.10, 0.12, 0.15]);
  assert.equal(aegisResult.matchedApplicationCount, 138);
  assert.equal(aegisResult.rateBasis, 'subtractive_aegis_recipient_hp_damage_denominator');
  assert.equal(aegisResult.rateBasis, 'subtractive_aegis_recipient_hp_damage_denominator');
  assert.equal(aegisResult.probabilitiesAssigned, false);
  assert.deepEqual(result.rates, [0.06, 0.08, 0.10, 0.12, 0.15]);
  assert.equal(result.resolvedUnitCount, 361);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.rates), true);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'keys'), originals.objectKeys);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isFinite'), originals.numberFinite);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'sort'), originals.arraySort);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'freeze'), originals.objectFreeze);
}

// Historical candidate collection and insertion sort must create own numeric
// slots directly; an inherited Array index setter must neither intercept nor
// drop rate values. Restore the exact prototype descriptors and length.
{
  const originalIndexZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const originalIndexOne = Object.getOwnPropertyDescriptor(Array.prototype, '1');
  const originalLength = Object.getOwnPropertyDescriptor(Array.prototype, 'length');
  let inheritedSetterCalls = 0;
  let guardedResult = null;
  const restore = (key, descriptor) => {
    if (descriptor) Object.defineProperty(Array.prototype, key, descriptor);
    else delete Array.prototype[key];
  };
  try {
    Object.defineProperty(Array.prototype, '0', {
      set() { inheritedSetterCalls += 1; },
      enumerable: false,
      configurable: true
    });
    Object.defineProperty(Array.prototype, '1', {
      set() { inheritedSetterCalls += 1; },
      enumerable: false,
      configurable: true
    });
    guardedResult = historicalFrostfireRateCandidates();
  } finally {
    restore('0', originalIndexZero);
    restore('1', originalIndexOne);
    Object.defineProperty(Array.prototype, 'length', originalLength);
  }
  assert.equal(inheritedSetterCalls, 0,
    'historical Frostfire rate collection/sort must publish own data slots');
  assert.deepEqual(guardedResult.rates, [0.06, 0.08, 0.10, 0.12, 0.15],
    'hostile inherited setters must not drop or reorder historical rates');
  assert.equal(guardedResult.resolvedUnitCount, 361);
  assert.equal(Object.isFrozen(guardedResult.rates), true);
}

// Historical-rate materialization must not use [[Set]] for numeric slots.
// A page-installed no-store setter would otherwise swallow rates[0], leave the
// result length at zero and cause every one of the 361 profiles to retry it.
{
  const originalIndexZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const originalDefineProperty = Object.defineProperty;
  let setterCalls = 0;
  let result;
  let failure = null;
  try {
    originalDefineProperty(Array.prototype, '0', {
      configurable: true,
      enumerable: false,
      set() { setterCalls += 1; }
    });
    try {
      result = historicalFrostfireRateCandidates();
    } catch (error) {
      failure = error;
    }
  } finally {
    if (originalIndexZero) originalDefineProperty(Array.prototype, '0', originalIndexZero);
    else delete Array.prototype[0];
  }
  assert.equal(setterCalls, 0,
    'historical Frostfire candidate materialization must not dispatch inherited numeric setters');
  assert.equal(failure, null);
  assert.deepEqual(result.rates, [0.06, 0.08, 0.10, 0.12, 0.15]);
  assert.equal(result.resolvedUnitCount, 361);
  for (let index = 0; index < result.rates.length; index += 1) {
    assert.equal(Object.hasOwn(result.rates, index), true,
      'each historical rate must remain an own array element');
  }
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '0'), originalIndexZero,
    'the exact inherited index-zero descriptor is restored');
}

// Unknown identities remain unobserved rather than inheriting another unit's rate.
assert.equal(runtimeFrostfireRate('not-in-pinned-profile').status, 'not_observed');

// Both the Aegis preflight and final application path must use the strict
// runtime adapter. The research-only observation API must never be called by
// the decision Engine directly.
const engineSource = fs.readFileSync(
  path.join(__dirname, '..', 'src/core/engine.js'),
  'utf8'
);
assert.match(
  engineSource,
  /const \{ runtimeFrostfireRate \} = __require\("src\/core\/frostfire_profiles\.js"\);/
);
assert.equal(
  (engineSource.match(/runtimeFrostfireRate\(proc\.unitId \?\? attackerRead\.id\)/g) || []).length,
  1,
  'the detached Runic/Runebound formula path must use the validated attacker snapshot'
);
assert.equal(
  (engineSource.match(/runtimeFrostfireRate\(proc\.unitId \?\? attacker\.id\)/g) || []).length,
  1,
  'the ordinary non-snapshot path must retain its original attacker identity read'
);
assert.doesNotMatch(engineSource, /observedFrostfireRate/);

console.log('Frostfire runtime profile gate passed: historical rate remains research-visible but withheld from Engine use without explicit current-loadout confirmation; Aegis and application paths both use the strict adapter');
