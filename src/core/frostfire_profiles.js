
'use strict';

// Small, canonical runtime-only slice of the historical profile store.
// The larger capture-derived profile APIs remain in profiles.js for Node
// research workflows; the live combat engine needs only this Frostfire rate.
const FROSTFIRE_PROFILES = __require("data/unit_frostfire_profiles.json");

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

module.exports = {
  observedFrostfireRate,
  requireCurrentLoadoutConfirmation,
  runtimeFrostfireRate
};

