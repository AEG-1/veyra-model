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
  historicalFrostfireRateCandidates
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
