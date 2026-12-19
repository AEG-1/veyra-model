
'use strict';

// Small, canonical runtime-only slice of the historical profile store.
// The larger capture-derived profile APIs remain in profiles.js for Node
// research workflows; the live combat engine needs only this Frostfire rate.
const FROSTFIRE_PROFILES = __require("data/unit_frostfire_profiles.json");

// This helper is invoked from the live mechanics provider after caller-owned
// roster/event descriptors have been inspected. Keep its bounded historical
// sensitivity projection independent of later page-realm intrinsic changes.
const FROSTFIRE_OBJECT_KEYS = Object.keys;
const FROSTFIRE_NUMBER = Number;
const FROSTFIRE_NUMBER_IS_FINITE = FROSTFIRE_NUMBER.isFinite;
const FROSTFIRE_NUMBER_IS_SAFE_INTEGER = FROSTFIRE_NUMBER.isSafeInteger;
const FROSTFIRE_ARRAY_IS_ARRAY = Array.isArray;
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


function historicalAegisEventRateCandidates() {
  const provenance = FROSTFIRE_PROFILES.provenance || null;
  const countRecord = provenance && provenance.aegisEventLevelCandidateRateCounts;
  const countKeys = countRecord && typeof countRecord === 'object'
      && !FROSTFIRE_ARRAY_IS_ARRAY(countRecord)
    ? FROSTFIRE_OBJECT_KEYS(countRecord) : [];
  const singleRedirectCount = provenance && provenance.aegisApplicationsWithSingleRedirectDenominator;
  const matchedApplicationCount = provenance && provenance.aegisApplicationsMatchingCandidateRates;
  const missingOrMultipleRedirectCount = provenance && provenance.aegisApplicationsMissingOrMultipleRedirects;
  const invalidRecipientDenominatorCount = provenance && provenance.aegisApplicationsWithInvalidRecipientDenominator;
  const expectedApplicationFormula = 'floor(target_damage_dealt * unit_rate) for non-Aegis; floor((target_damage_dealt - aegis_redirected_protector_post_shield_hp_damage) * unit_rate) for Aegis';
  const expectedRecipientDamageFormula = 'target_damage_dealt - single numeric Aegis redirected damage value; capture message labels the latter as damage delivered to the protector';

  const unavailable = () => FROSTFIRE_OBJECT_FREEZE({
    schema: 'veyra.frostfire.historical_aegis_event_rate_candidates.v1',
    status: 'not_available',
    rates: FROSTFIRE_OBJECT_FREEZE([]),
    matchedApplicationCount: 0,
    rateBasis: null,
    applicationFormula: null,
    recipientDamageFormula: null,
    historical: true,
    currentLoadoutConfirmed: false,
    probabilitiesAssigned: false,
    formulaStageConfirmed: false
  });

  if (!FROSTFIRE_NUMBER_IS_SAFE_INTEGER(singleRedirectCount)
      || singleRedirectCount < 1
      || !FROSTFIRE_NUMBER_IS_SAFE_INTEGER(matchedApplicationCount)
      || matchedApplicationCount !== singleRedirectCount
      || missingOrMultipleRedirectCount !== 0
      || invalidRecipientDenominatorCount !== 0
      || provenance.applicationFormula !== expectedApplicationFormula
      || provenance.aegisRecipientDamageFormula !== expectedRecipientDamageFormula
      || countKeys.length === 0) return unavailable();

  const rates = [];
  let countedApplications = 0;
  for (let index = 0; index < countKeys.length; index += 1) {
    const rate = FROSTFIRE_NUMBER(countKeys[index]);
    const count = countRecord[countKeys[index]];
    if (!FROSTFIRE_NUMBER_IS_FINITE(rate) || rate <= 0 || rate >= 1
        || !FROSTFIRE_NUMBER_IS_SAFE_INTEGER(count) || count <= 0) return unavailable();
    for (let rateIndex = 0; rateIndex < rates.length; rateIndex += 1) {
      if (rates[rateIndex] === rate) return unavailable();
    }
    frostfireArrayWrite(rates, rates.length, rate);
    countedApplications += count;
    if (!FROSTFIRE_NUMBER_IS_SAFE_INTEGER(countedApplications)) return unavailable();
  }
  if (countedApplications !== matchedApplicationCount) return unavailable();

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
    schema: 'veyra.frostfire.historical_aegis_event_rate_candidates.v1',
    status: 'resolved_historical_candidates',
    rates: FROSTFIRE_OBJECT_FREEZE(rates),
    matchedApplicationCount: countedApplications,
    rateBasis: 'subtractive_aegis_recipient_hp_damage_denominator',
    applicationFormula: expectedApplicationFormula,
    recipientDamageFormula: expectedRecipientDamageFormula,
    historical: true,
    currentLoadoutConfirmed: false,
    probabilitiesAssigned: false,
    formulaStageConfirmed: false
  });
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
  historicalFrostfireRateCandidates,
  historicalAegisEventRateCandidates
};

