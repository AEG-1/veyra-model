
'use strict';

// Small, canonical runtime-only slice of the historical profile store.
// The larger capture-derived profile APIs remain in profiles.js for Node
// research workflows; the live combat engine needs only this Frostfire rate.
const FROSTFIRE_PROFILES = __require("data/unit_frostfire_profiles.json");

// This helper is invoked from the live mechanics provider after caller-owned
// roster/event descriptors have been inspected. Keep its bounded historical
// sensitivity projection independent of later page-realm intrinsic changes.
const FROSTFIRE_OBJECT_KEYS = Object.keys;
const FROSTFIRE_NUMBER_IS_FINITE = Number.isFinite;
const FROSTFIRE_OBJECT_FREEZE = Object.freeze;
const FROSTFIRE_OBJECT_DEFINE_PROPERTY = Object.defineProperty;

function frostfireArrayWrite(array, index, value) {
  FROSTFIRE_OBJECT_DEFINE_PROPERTY(array, index, {
    value, enumerable: true, writable: true, configurable: true
  });
  return value;
}

function observedFrostfireRate(unitId) {
  const profile = FROSTFIRE_PROFILES.units[String(unitId)] || null;
  if (!profile) return { status: 'not_observed', unitId: String(unitId) };
  if (profile.status !== 'resolved_unique_observed_rate') {
    return {
      status: 'ambiguous_or_unmodelled',
      unitId: String(unitId),
      observations: profile.observationCount,
      candidateRates: profile.candidateRates || [],
      observedRatioBins: profile.observedRatioBins || []
    };
  }
  return {
    status: 'resolved',
    unitId: String(unitId),
    rate: profile.rate,
    observations: profile.observationCount,
    matches: profile.matchCount,
    historical: true,
    // A historical unique rate is still not a current-loadout fact. Only an
    // explicit true marker backed by a current source may authorize runtime use.
    currentLoadoutConfirmed: profile.currentLoadoutConfirmed === true
  };
}

function requireCurrentLoadoutConfirmation(profile) {
  if (!profile || profile.status !== 'resolved' || profile.currentLoadoutConfirmed === true) {
    return profile;
  }
  // Keep the historical observation available to research callers, but do not
  // expose its rate through the runtime adapter until loadout confirmation exists.
  const { rate: _historicalRate, ...withoutRate } = profile;
  return { ...withoutRate, status: 'historical_profile_not_currently_confirmed' };
}

function runtimeFrostfireRate(unitId) {
  return requireCurrentLoadoutConfirmation(observedFrostfireRate(unitId));
}

// Research-only sensitivity candidates. These are distinct unique historical
// per-unit observations from the pinned corpus, not a current actor/loadout
// identity, a probability distribution, or permission for runtime Engine use.
function historicalFrostfireRateCandidates() {
  const units = FROSTFIRE_PROFILES.units || {};
  const unitIds = FROSTFIRE_OBJECT_KEYS(units);
  const rates = [];
  let resolvedUnitCount = 0;
  for (let index = 0; index < unitIds.length; index += 1) {
    const profile = units[unitIds[index]];
    if (!profile || profile.status !== 'resolved_unique_observed_rate'
        || typeof profile.rate !== 'number' || !FROSTFIRE_NUMBER_IS_FINITE(profile.rate)
        || profile.rate <= 0) continue;
    resolvedUnitCount += 1;
    let seen = false;
    for (let rateIndex = 0; rateIndex < rates.length; rateIndex += 1) {
      if (rates[rateIndex] === profile.rate) { seen = true; break; }
    }
    if (!seen) frostfireArrayWrite(rates, rates.length, profile.rate);
  }
  // Keep the result order deterministic without dispatching through a
  // page-replaced Array.prototype.sort after source callbacks have run.
  for (let index = 1; index < rates.length; index += 1) {
    const value = rates[index];
    let insertion = index;
    while (insertion > 0 && rates[insertion - 1] > value) {
      frostfireArrayWrite(rates, insertion, rates[insertion - 1]);
      insertion -= 1;
    }
    frostfireArrayWrite(rates, insertion, value);
  }
  return FROSTFIRE_OBJECT_FREEZE({
    schema: 'veyra.frostfire.historical_rate_candidates.v1',
    rates: FROSTFIRE_OBJECT_FREEZE(rates),
    resolvedUnitCount,
    unitCount: unitIds.length,
    historical: true,
    currentLoadoutConfirmed: false
  });
}

module.exports = {
  observedFrostfireRate,
  requireCurrentLoadoutConfirmation,
  runtimeFrostfireRate,
  historicalFrostfireRateCandidates
};

