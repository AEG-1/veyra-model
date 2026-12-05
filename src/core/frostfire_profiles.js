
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
    currentLoadoutConfirmed: false
  };
}

module.exports = { observedFrostfireRate };

