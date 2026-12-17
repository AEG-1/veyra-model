'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const CaptureObservationAdapter = require('../research/capture/capture_observation_adapter.js');
const CaptureTurnCycleObserver = require('../research/capture/capture_turn_cycle_observer.js');

function manifestEnvelope(roster, matchId = 777001, observerContext = { mySide: 'ally', myKey: 'ally:1' }) {
  return {
    s: 'matches',
    d: {
      matchId: String(matchId),
      firstSeen: 1730000000123,
      sessionId: 'synthetic-session',
      mode: 'pvp',
      mySide: observerContext.mySide,
      myKey: observerContext.myKey,
      roster
    },
    _source: { archiveMember: 'synthetic/matches.ndjson' }
  };
}

const allyLoadout = {
  atkBase: 120,
  eqAtk: 24,
  petAtk: 0,
  defBase: 90,
  eqDef: 12,
  petDef: 6,
  critChance: 0
};
const enemyLoadout = {
  atkBase: 80,
  eqAtk: 10,
  petAtk: 5,
  defBase: 110,
  eqDef: 18,
  petDef: 2,
  critChance: 0.25
};
const envelope = manifestEnvelope({
  'ally:1': {
    side: 'ally', slot: 1, name: 'Alpha', cls: 'Mage',
    raw: { role: 'Mage', hp_max: 1000 },
    loadout: allyLoadout
  },
  'enemy:1': {
    side: 'enemy', slot: 1, name: 'Beta', cls: 'Warrior',
    raw: { role: 'Warrior', hp_max: 1200 },
    loadout: enemyLoadout
  }
});

const manifest = CaptureObservationAdapter.normalizeCaptureMatchResearch247(envelope);
const alpha = manifest.roster.find(row => row.unitKey === 'ally:1');
const beta = manifest.roster.find(row => row.unitKey === 'enemy:1');

assert.deepEqual(alpha.loadout, {
  attack: { base: 120, equipment: 24, pet: 0 },
  defense: { base: 90, equipment: 12, pet: 6 },
  criticalChance: 0
});
assert.equal(alpha.loadoutCoverage.containerState, 'present');
assert.equal(alpha.loadoutCoverage.observedFieldCount, 7);
assert.equal(alpha.loadoutCoverage.validNumericFieldCount, 7);
assert.equal(alpha.loadoutCoverage.presentFieldCount, 7);
assert.equal(alpha.loadoutCoverage.invalidFieldCount, 0);
assert.equal(alpha.loadoutCoverage.complete, true);
assert.equal(alpha.loadoutCoverage.fieldStates.attack.pet.state, 'numeric_zero');
assert.equal(alpha.loadoutCoverage.fieldStates.criticalChance.state, 'numeric_zero');
assert.equal(beta.loadout.attack.base, 80);
assert.equal(beta.loadout.defense.base, 110);
assert.notDeepEqual(alpha.loadout, beta.loadout,
  'manifest loadout values remain bound to each exact roster actor');

// Null, inherited, accessor-backed, string and non-finite values must not be
// coerced into numeric profile channels. Explicit numeric zero remains valid.
{
  let getterCalls = 0;
  const inheritedLoadout = Object.create({ eqAtk: 999 });
  inheritedLoadout.atkBase = 55;
  inheritedLoadout.petAtk = '15';
  inheritedLoadout.defBase = 70;
  Object.defineProperty(inheritedLoadout, 'eqDef', {
    enumerable: true,
    get() { getterCalls += 1; return 33; }
  });
  inheritedLoadout.petDef = 0;
  inheritedLoadout.critChance = null;
  const partial = CaptureObservationAdapter.normalizeCaptureMatchResearch247(
    manifestEnvelope({
      'ally:1': { side: 'ally', slot: 1, name: 'Partial', raw: {}, loadout: inheritedLoadout }
    }, 777002)
  ).roster[0];

  assert.deepEqual(partial.loadout, {
    attack: { base: 55 },
    defense: { base: 70, pet: 0 }
  });
  assert.equal(partial.loadoutCoverage.observedFieldCount, 3);
  assert.equal(partial.loadoutCoverage.validNumericFieldCount, 3);
  assert.equal(partial.loadoutCoverage.presentFieldCount, 6);
  assert.equal(partial.loadoutCoverage.invalidFieldCount, 3);
  assert.equal(partial.loadoutCoverage.complete, false);
  assert.equal(partial.loadoutFieldStates.attack.equipment.state, 'absent',
    'inherited loadout values are not own manifest observations');
  assert.equal(partial.loadoutFieldStates.attack.pet.state, 'invalid_type');
  assert.equal(partial.loadoutFieldStates.defense.equipment.state, 'accessor');
  assert.equal(partial.loadoutFieldStates.defense.pet.state, 'numeric_zero');
  assert.equal(partial.loadoutFieldStates.criticalChance.state, 'explicit_null');
  assert.equal(getterCalls, 0, 'loadout field accessors must never execute');
}

{
  const nonFinite = CaptureObservationAdapter.normalizeCaptureMatchResearch247(
    manifestEnvelope({
      'ally:1': {
        side: 'ally', slot: 1, name: 'NonFinite', raw: {},
        loadout: { atkBase: Infinity, eqAtk: NaN, petAtk: 1 }
      }
    }, 777003)
  ).roster[0];
  assert.equal(nonFinite.loadout.attack.pet, 1);
  assert.equal(nonFinite.loadoutFieldStates.attack.base.state, 'non_finite');
  assert.equal(nonFinite.loadoutFieldStates.attack.equipment.state, 'non_finite');
  assert.equal(nonFinite.loadoutCoverage.complete, false);
}

{
  let containerGetterCalls = 0;
  const member = { side: 'ally', slot: 1, name: 'Accessor container', raw: {} };
  Object.defineProperty(member, 'loadout', {
    enumerable: true,
    get() { containerGetterCalls += 1; return allyLoadout; }
  });
  assert.throws(() => CaptureObservationAdapter.normalizeCaptureMatchResearch247(
    manifestEnvelope({ 'ally:1': member }, 777004)
  ), error => error?.code === 'R247_LOADOUT_CONTAINER_ACCESSOR');
  assert.equal(containerGetterCalls, 0,
    'the loadout container accessor is rejected without execution');
}

// The R430 reconciler already consumes R247's validated per-actor historical
// manifest values. R439 previously projected only actor identity and dropped
// those values; it now retains the same typed evidence beside each actor.
const integrated = CaptureTurnCycleObserver.buildCaptureObservationTurnCycleBundleResearch439(
  [envelope],
  { archiveSha256: 'a'.repeat(64) }
);
const cycleRoster = new Map(integrated.turnCycleLedger.roster.map(row => [row.unitKey, row]));
const alphaCycle = cycleRoster.get('ally:1');
const betaCycle = cycleRoster.get('enemy:1');

assert.deepEqual(alphaCycle.manifestLoadoutEvidence.values, alpha.loadout);
assert.deepEqual(alphaCycle.manifestLoadoutEvidence.coverage, alpha.loadoutCoverage);
assert.equal(alphaCycle.manifestLoadoutEvidence.schema,
  'veyra.historical_actor_manifest_loadout.r247.v1');
assert.equal(alphaCycle.manifestLoadoutEvidence.provenance.matchId, '777001');
assert.equal(alphaCycle.manifestLoadoutEvidence.provenance.manifestFirstSeenAtMs, 1730000000123);
assert.equal(alphaCycle.manifestLoadoutEvidence.provenance.fieldTimestampStatus,
  'no_field_specific_observation_timestamp');
assert.deepEqual(alphaCycle.manifestLoadoutEvidence.provenance.observerContext, {
  side: 'ally',
  unitKey: 'ally:1',
  perspectiveStatus: 'manifest_observer_mapping_present',
  sideLabelsSemantics: 'manifest_mySide_identifies_observer_side_for_this_capture_context',
  sideKeyCoherence: 'observer_side_matches_structural_key_prefix'
});
assert.deepEqual(betaCycle.manifestLoadoutEvidence.provenance.observerContext,
  alphaCycle.manifestLoadoutEvidence.provenance.observerContext,
  'all actor rows retain the same manifest observer anchor');
assert.equal(alphaCycle.manifestLoadoutEvidence.temporalScope,
  'historical_first_seen_match_manifest_only');
assert.equal(alphaCycle.manifestLoadoutEvidence.currentStatePromotion,
  'not_permitted_without_time_ordered_lifecycle_reconstruction');
assert.equal(alphaCycle.manifestLoadoutEvidence.decisionEligible, false);
assert.notDeepEqual(alphaCycle.manifestLoadoutEvidence.values,
  betaCycle.manifestLoadoutEvidence.values);
assert.equal(integrated.tickLedger.unitProfiles['ally:1'].manifestReference.currentLiveAuthority, false);
assert.equal(integrated.tickLedger.unitProfiles['ally:1'].manifestReference.fieldSpecificTimestampAvailable, false);
assert.deepEqual(integrated.tickLedger.unitProfiles['ally:1'].manifestReference.loadout, alpha.loadout,
  'R430 must retain the exact actor-bound R247 values as a historical reference');
assert.deepEqual(integrated.tickLedger.unitProfiles['ally:1'].manifestReference.loadoutCoverage, alpha.loadoutCoverage,
  'R430 must preserve completeness and field-state metadata');
assert.equal(integrated.turnCycleLedger.qualification.trainingEligible, false);
assert.equal(integrated.turnCycleLedger.qualification.realMatchQualified, false);

// A missing observer mapping must remain unresolved; the ledger must not
// invent a controlled actor or side orientation from roster labels alone.
const unresolvedObserverBundle = CaptureTurnCycleObserver.buildCaptureObservationTurnCycleBundleResearch439(
  [manifestEnvelope({
    'ally:1': {
      side: 'ally', slot: 1, name: 'Unanchored', raw: {}, loadout: allyLoadout
    }
  }, 777005, { mySide: null, myKey: null })],
  { archiveSha256: 'b'.repeat(64) }
);
const unresolvedEvidence = unresolvedObserverBundle.turnCycleLedger.roster[0].manifestLoadoutEvidence;
assert.deepEqual(unresolvedEvidence.provenance.observerContext, {
  side: null,
  unitKey: null,
  perspectiveStatus: 'manifest_observer_mapping_unresolved',
  sideLabelsSemantics: 'ally_enemy_labels_are_capture_labels_not_proven_observer_relative',
  sideKeyCoherence: 'observer_side_or_key_unavailable'
});

function assertObserverMappingCase({ side, key, matchId, expectedSide, expectedKey,
  expectedStatus, expectedSemantics, expectedCoherence }) {
  const bundle = CaptureTurnCycleObserver.buildCaptureObservationTurnCycleBundleResearch439(
    [manifestEnvelope({
      'ally:1': {
        side: 'ally', slot: 1, name: 'Observer mapping case', raw: {}, loadout: allyLoadout
      }
    }, matchId, { mySide: side, myKey: key })],
    { archiveSha256: 'c'.repeat(64) }
  );
  assert.equal(bundle.manifest.observerContext.mySide, expectedSide);
  assert.equal(bundle.manifest.observerContext.myKey, expectedKey);
  assert.equal(bundle.manifest.observerContext.perspectiveStatus, expectedStatus);
  assert.equal(bundle.manifest.observerContext.sideLabelsSemantics, expectedSemantics);
  assert.equal(bundle.manifest.provenance.observerPerspectiveStatus, expectedStatus);
  assert.equal(bundle.manifest.provenance.observerSide, expectedSide);
  assert.equal(bundle.manifest.provenance.observerKey, expectedKey);
  const evidence = bundle.turnCycleLedger.roster[0].manifestLoadoutEvidence;
  assert.equal(evidence.provenance.observerContext.perspectiveStatus, expectedStatus);
  assert.equal(evidence.provenance.observerContext.sideLabelsSemantics, expectedSemantics);
  assert.equal(evidence.provenance.observerContext.sideKeyCoherence, expectedCoherence);
  assert.equal(evidence.temporalScope, 'historical_first_seen_match_manifest_only');
  assert.equal(evidence.decisionEligible, false);
}

assertObserverMappingCase({
  side: 'north', key: 'north:1', matchId: 777006,
  expectedSide: null, expectedKey: 'north:1',
  expectedStatus: 'manifest_observer_mapping_invalid',
  expectedSemantics: 'observer_mapping_not_established',
  expectedCoherence: 'observer_side_or_key_unavailable'
});
assertObserverMappingCase({
  side: 'ally', key: '   ', matchId: 777007,
  expectedSide: 'ally', expectedKey: null,
  expectedStatus: 'manifest_observer_mapping_invalid',
  expectedSemantics: 'observer_mapping_not_established',
  expectedCoherence: 'observer_side_or_key_unavailable'
});
assertObserverMappingCase({
  side: 'ally', key: 123, matchId: 777008,
  expectedSide: 'ally', expectedKey: null,
  expectedStatus: 'manifest_observer_mapping_invalid',
  expectedSemantics: 'observer_mapping_not_established',
  expectedCoherence: 'observer_side_or_key_unavailable'
});
assertObserverMappingCase({
  side: 'ally', key: 'enemy:1', matchId: 777009,
  expectedSide: 'ally', expectedKey: 'enemy:1',
  expectedStatus: 'manifest_observer_mapping_invalid',
  expectedSemantics: 'observer_side_key_prefix_mismatch',
  expectedCoherence: 'observer_side_key_prefix_mismatch'
});

assertObserverMappingCase({
  side: 'ally', key: 'ally', matchId: 777010,
  expectedSide: 'ally', expectedKey: 'ally',
  expectedStatus: 'manifest_observer_mapping_invalid',
  expectedSemantics: 'observer_side_key_prefix_mismatch',
  expectedCoherence: 'observer_side_key_prefix_mismatch'
});

// Historical manifest evidence must not cross into the live R439 roster,
// even if a caller combines the static capture object with live roster input.
const liveLedger = CaptureTurnCycleObserver.createLiveTurnCycleObservationLedgerResearch439({
  matchId: '777001'
});
const liveResult = liveLedger.ingest({
  matchId: '777001',
  cursor: {
    sinceLogId: 0,
    lastLogId: 0,
    status: 'contiguous_response_batch_only',
    assessed: true
  },
  logRows: []
}, {
  roster: [{
    unitKey: 'enemy:1',
    side: 'enemy',
    slot: 1,
    name: 'Beta',
    className: 'Warrior',
    manifestLoadoutEvidence: betaCycle.manifestLoadoutEvidence
  }]
});
assert.equal(liveResult.accepted, true);
assert.equal(liveResult.snapshot.roster.length, 1);
assert.equal(liveResult.snapshot.roster[0].unitKey, 'enemy:1');
assert.equal(Object.prototype.hasOwnProperty.call(
  liveResult.snapshot.roster[0], 'manifestLoadoutEvidence'), false,
  'R439 live roster must not ingest historical first-seen loadout evidence');
assert.equal(Object.prototype.hasOwnProperty.call(
  liveResult.snapshot.roster[0], 'className'), false,
  'R439 live roster projection remains limited to its live identity schema');

// The capture adapter is imported by the browser's lazy turn-cycle observer.
// Its manifest and raw-snapshot projections must remain callable when the page
// realm has replaced Array iteration; array algorithms may run, but no Array
// iterator, Set(array), pair destructuring or Object.fromEntries(array) is used.
{
  const originalArrayIterator = Array.prototype[Symbol.iterator];
  let iteratorCalls = 0;
  let poisonedManifest = null;
  let poisonedTurn = null;
  let poisonedRawSnapshot = null;
  let failure = null;
  try {
    Array.prototype[Symbol.iterator] = function () {
      iteratorCalls += 1;
      throw new Error('capture observation adapter consumed the poisoned page Array iterator');
    };
    poisonedManifest = CaptureObservationAdapter.normalizeCaptureMatchResearch247(envelope);
    poisonedTurn = CaptureObservationAdapter.normalizeCaptureTurnResearch247({
      s: 'turns',
      d: {
        matchId: '777001',
        id: 'turn-1',
        turnNo: 1,
        t: 1730000000456,
        units: [{
          key: 'ally:1', side: 'ally', slot: 1, name: 'Alpha',
          cls: 'Mage', hp: 90, hpMax: 100, tok: 0, fx: []
        }]
      }
    });
    poisonedRawSnapshot = CaptureObservationAdapter.normalizeRawSnapshotResearch247({
      s: 'raw',
      d: {
        matchId: '777001',
        kind: 'first',
        t: 1730000000789,
        state: {
          match: { turn_no: 1, ended: false },
          viewer: { side: 'ally', is_spectator: false, can_act: true },
          me: { in_match: true },
          last_log_id: 0,
          new_logs: [],
          teams: {
            ally: {
              players_by_num: {
                1: {
                  key: 'ally:1', username: 'Alpha', tokens: 0,
                  hp: 90, hp_max: 100, effects: []
                }
              }
            },
            enemy: {
              players_by_num: {
                1: {
                  key: 'enemy:1', username: 'Beta', tokens: 5,
                  hp: 80, hp_max: 100, effects: []
                }
              }
            }
          }
        }
      }
    });
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype[Symbol.iterator] = originalArrayIterator;
  }
  assert.equal(failure, null,
    'capture manifest, turn and raw-snapshot projections complete under a poisoned page iterator: '
      + (failure?.message || ''));
  assert.equal(iteratorCalls, 0,
    'capture adapter projections do not invoke the page Array iterator');
  assert.deepEqual(poisonedManifest.roster, manifest.roster,
    'manifest actor/loadout projection is unchanged under a poisoned iterator');
  assert.equal(poisonedTurn.units.length, 1);
  assert.equal(poisonedTurn.units[0].tokens, 0,
    'zero token balance remains an observed value under a poisoned iterator');
  assert.deepEqual(poisonedRawSnapshot.units.map(row => row.unitKey), ['ally:1', 'enemy:1']);
  assert.equal(poisonedRawSnapshot.controlContextObservation.viewer.can_act.value, true);
  assert.equal(poisonedRawSnapshot.units[0].tokens, 0);
  assert.equal(poisonedRawSnapshot.units[1].tokens, 5);
}

console.log('R247/R430/R439 historical actor loadout evidence contract passed: typed source states, actor binding, offline-only manifest bridge and live-path isolation');
