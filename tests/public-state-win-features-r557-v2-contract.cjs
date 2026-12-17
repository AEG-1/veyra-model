'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const Legacy = require('../training/wpr/policy_win_features.js');
const FeatureV2 = require('../training/wpr/policy_win_features_r557_v2.js');
const SelfPlay = require('../training/pipeline/engine_selfplay_runner.js');
const ValueObservation = require('../src/strategy/strategic_value_observation.js');

const PROVIDER_ID = 'veyra-public-state-win-features-v2';
const SOURCE_PATH = path.join(__dirname, '..', 'training/wpr/policy_win_features_r557_v2.js');

function unit(side, position, extra = {}) {
  return {
    ref: side + ':' + position,
    side,
    hp: 10,
    maxHP: 10,
    alive: true,
    ...extra
  };
}

function observation(selfUnits, opponentUnits) {
  return {
    schema: 'veyra_public_state_value_observation_v3',
    perspectiveSide: 'self',
    units: selfUnits.concat(opponentUnits)
  };
}

function baseRows() {
  const self = [
    unit('self', 1, {
      chaosMarks: 0, poisoned: true, reviveShieldAmount: 0, reviveShieldTurns: 0,
      tauntTurnsRemaining: 0,
      burnTurns: 0,
      burnDamagePenaltyActive: false, burnActionPending: true, tauntSkipNextOwnerEnd: false
    }),
    unit('self', 2, {
      chaosMarks: 4, poisoned: false, reviveShieldAmount: 2.5, reviveShieldTurns: 2,
      tauntTurnsRemaining: 2,
      burnTurns: 1,
      burnDamagePenaltyActive: true, burnActionPending: false, tauntSkipNextOwnerEnd: true
    }),
    unit('self', 3), unit('self', 4), unit('self', 5)
  ];
  const opponent = [
    unit('opponent', 1, {
      chaosMarks: 2, poisoned: false, reviveShieldAmount: 0, reviveShieldTurns: 0,
      tauntTurnsRemaining: 2,
      burnDamagePenaltyActive: false, burnActionPending: false, tauntSkipNextOwnerEnd: false
    }),
    unit('opponent', 2, {
      chaosMarks: 6, reviveShieldAmount: 5, reviveShieldTurns: 2,
      burnActionPending: true, tauntSkipNextOwnerEnd: true
    }),
    unit('opponent', 3), unit('opponent', 4), unit('opponent', 5)
  ];
  return { self, opponent };
}

const binding = SelfPlay.resolveRegisteredRolloutFeatureProvider(PROVIDER_ID);
assert.ok(binding, 'R557.4 WPR v2 provider must be registered in maintained self-play');
assert.equal(binding.id, PROVIDER_ID);
assert.equal(binding.version, '2.0.0');
assert.equal(binding.moduleId, 'training/wpr/policy_win_features_r557_v2.js');
assert.equal(binding.exportName, 'buildPublicStateWinFeaturesV2');
const sourceSha256 = crypto.createHash('sha256').update(fs.readFileSync(SOURCE_PATH)).digest('hex');
assert.equal(binding.sourceSha256, sourceSha256,
  'the runner registry must bind the exact v2 source bytes');
assert.equal(binding.configSha256, Learning.digest(FeatureV2.PUBLIC_STATE_WIN_FEATURE_CONFIG));
assert.deepEqual(binding.featureNames, FeatureV2.PUBLIC_STATE_WIN_FEATURE_NAMES);

const legacyBinding = SelfPlay.resolveRegisteredRolloutFeatureProvider('veyra-public-state-win-features');
assert.ok(legacyBinding, 'the frozen v1 provider must remain registered');
assert.equal(legacyBinding.version, '1.0.0');
assert.equal(legacyBinding.moduleId, 'training/wpr/policy_win_features.js');
assert.equal(legacyBinding.sourceSha256,
  '6058f1f59a87499f3a390a638781befb90a689743b6f703e367cd26b1e67323b');

const fixtures = baseRows();
const input = observation(fixtures.self, fixtures.opponent);
const v1Features = Legacy.buildPublicStateWinFeatures(input);
const v2Features = FeatureV2.buildPublicStateWinFeaturesV2(input);
for (let index = 0; index < Legacy.PUBLIC_STATE_WIN_FEATURE_NAMES.length; index += 1) {
  const name = Legacy.PUBLIC_STATE_WIN_FEATURE_NAMES[index];
  assert.equal(v2Features[name], v1Features[name],
    'v2 must preserve the established v1 feature value: ' + name);
}
assert.deepEqual(Object.keys(v2Features), FeatureV2.PUBLIC_STATE_WIN_FEATURE_NAMES);
assert.equal(
  new Set(FeatureV2.PUBLIC_STATE_WIN_FEATURE_CONFIG.optionalNumericFields).size,
  FeatureV2.PUBLIC_STATE_WIN_FEATURE_CONFIG.optionalNumericFields.length,
  'each optional numeric input must appear once in the frozen v2 feature config'
);

assert.equal(v2Features.self_chaos_marks_mean, 2);
assert.equal(v2Features.self_chaos_marks_mean_known_fraction, 0.4,
  'explicit zero Chaos Marks is known, while absent rows remain unknown');
assert.equal(v2Features.opponent_chaos_marks_mean, 4);
assert.equal(v2Features.chaos_marks_mean_diff, -2);
assert.equal(v2Features.chaos_marks_mean_diff_known, 1);

assert.equal(v2Features.self_poisoned_fraction, 0.5);
assert.equal(v2Features.self_poisoned_fraction_known_fraction, 0.4);
assert.equal(v2Features.opponent_poisoned_fraction, 0);
assert.equal(v2Features.opponent_poisoned_fraction_known_fraction, 0.2,
  'explicit false is known and missing is not treated as false');
assert.equal(v2Features.poisoned_fraction_diff, 0.5);
assert.equal(v2Features.poisoned_fraction_diff_known, 1);

assert.equal(v2Features.self_revive_shield_amount_fraction_of_max_hp, 0.125);
assert.equal(v2Features.opponent_revive_shield_amount_fraction_of_max_hp, 0.25);
assert.equal(v2Features.revive_shield_amount_fraction_of_max_hp_diff, -0.125);
assert.equal(v2Features.self_revive_shield_turns_mean, 1);
assert.equal(v2Features.opponent_revive_shield_turns_mean, 1);

assert.equal(v2Features.self_taunt_turns_remaining_mean, 1);
assert.equal(v2Features.self_taunt_turns_remaining_mean_known_fraction, 0.4,
  'explicit zero and positive Taunt clocks are known; absent actors remain unknown');
assert.equal(v2Features.opponent_taunt_turns_remaining_mean, 2);
assert.equal(v2Features.opponent_taunt_turns_remaining_mean_known_fraction, 0.2);
assert.equal(v2Features.taunt_turns_remaining_mean_diff, -1);
assert.equal(v2Features.taunt_turns_remaining_mean_diff_known, 1);

assert.equal(v2Features.self_burn_damage_penalty_active_fraction, 0.5);
assert.equal(v2Features.self_burn_damage_penalty_active_fraction_known_fraction, 0.4);
assert.equal(v2Features.opponent_burn_damage_penalty_active_fraction, 0);
assert.equal(v2Features.opponent_burn_damage_penalty_active_fraction_known_fraction, 0.2);
assert.equal(v2Features.burn_damage_penalty_active_fraction_diff, 0.5);
assert.equal(v2Features.burn_damage_penalty_active_fraction_diff_known, 1);
assert.equal(v2Features.self_burn_action_pending_fraction, 0.5);
assert.equal(v2Features.opponent_burn_action_pending_fraction, 0.5);
assert.equal(v2Features.burn_action_pending_fraction_diff, 0);
assert.equal(v2Features.self_taunt_skip_next_owner_end_fraction, 0.5);
assert.equal(v2Features.opponent_taunt_skip_next_owner_end_fraction, 0.5);

// When both Engine Poison channels are present they describe one mechanic and
// must not produce contradictory WPR inputs. Missing one channel remains valid.
{
  for (const conflict of [
    { poisonTurns: 2, poisoned: false },
    { poisonTurns: 0, poisoned: true }
  ]) {
    const rows = baseRows();
    rows.self[0].poisonTurns = conflict.poisonTurns;
    rows.self[0].poisoned = conflict.poisoned;
    assert.throws(() => FeatureV2.buildPublicStateWinFeaturesV2(
      observation(rows.self, rows.opponent)
    ), /Poison counter and boolean state disagree/);
  }
}


// An absent mechanic is represented by value=0 plus knownFraction=0. It is not
// confused with an observed zero/false, and the side difference is unqualified.
{
  const unknown = observation(
    [unit('self', 1), unit('self', 2), unit('self', 3), unit('self', 4), unit('self', 5)],
    [unit('opponent', 1), unit('opponent', 2), unit('opponent', 3), unit('opponent', 4), unit('opponent', 5)]
  );
  const features = FeatureV2.buildPublicStateWinFeaturesV2(unknown);
  const metrics = [
    'chaos_marks_mean',
    'poisoned_fraction',
    'revive_shield_amount_fraction_of_max_hp',
    'revive_shield_turns_mean',
    'taunt_turns_remaining_mean',
    'burn_damage_penalty_active_fraction',
    'burn_action_pending_fraction',
    'taunt_skip_next_owner_end_fraction'
  ];
  for (let metricIndex = 0; metricIndex < metrics.length; metricIndex += 1) {
    const metric = metrics[metricIndex];
    for (const side of ['self', 'opponent']) {
      assert.equal(features[side + '_' + metric], 0);
      assert.equal(features[side + '_' + metric + '_known_fraction'], 0);
    }
    assert.equal(features[metric + '_diff'], 0);
    assert.equal(features[metric + '_diff_known'], 0);
  }
}

// The WPR public-value observation must consume the same own-data/source-state
// snapshot as the actor-observable path; provider checks happen only after this
// projection and therefore cannot repair an upstream getter or sidecar bypass.
{
  let getterCalls = 0;
  const owner = {
    id: 'owner-1', side: 'ally', hp: 10, maxHP: 10, alive: true,
    burnTurns: 0,
    sourceFieldStates: { burnTurns: 'number_zero' }
  };
  const opponent = {
    id: 'opponent-1', side: 'enemy', hp: 10, maxHP: 10, alive: true
  };
  Object.defineProperty(opponent, 'burnTurns', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 7;
    }
  });
  const projected = ValueObservation.buildPublicStateValueObservation(
    [owner, opponent], 'ally'
  );
  assert.equal(projected.units[0].burnTurns, 0,
    'explicit source-backed zero must survive the WPR public-value projection');
  assert.equal(Object.prototype.hasOwnProperty.call(projected.units[1], 'burnTurns'), false,
    'an accessor-backed public status must remain unknown before the WPR provider runs');
  assert.equal(getterCalls, 0);
  const features = FeatureV2.buildPublicStateWinFeaturesV2(projected);
  assert.equal(features.self_burn_turns_mean, 0);
  assert.equal(features.self_burn_turns_mean_known_fraction, 1);
  assert.equal(features.opponent_burn_turns_mean_known_fraction, 0);
}

{
  const owner = {
    id: 'owner-1', side: 'ally', hp: 10, maxHP: 10, alive: true,
    burnTurns: 0,
    sourceFieldStates: { burnTurns: 'number_positive' }
  };
  const opponent = {
    id: 'opponent-1', side: 'enemy', hp: 10, maxHP: 10, alive: true,
    burnTurns: 2,
    sourceFieldStates: { burnTurns: 'number_zero' }
  };
  const projected = ValueObservation.buildPublicStateValueObservation(
    [owner, opponent], 'ally'
  );
  assert.equal(Object.prototype.hasOwnProperty.call(projected.units[0], 'burnTurns'), false,
    'a source-sidecar mismatch must not enter WPR value rows');
  assert.equal(Object.prototype.hasOwnProperty.call(projected.units[1], 'burnTurns'), false,
    'a source-sidecar mismatch must not enter WPR value rows');
  const features = FeatureV2.buildPublicStateWinFeaturesV2(projected);
  assert.equal(features.self_burn_turns_mean_known_fraction, 0);
  assert.equal(features.opponent_burn_turns_mean_known_fraction, 0);
}

// R246 public-value projection must preserve newly added WPR mechanic fields
// before the v2 provider sees them. This provider accepts balanced 1v1/5v5;
// use 5v5 so two own-data rows can prove observed zero/false and positive values
// while every other actor row remains unknown.
{
  const ownerZero = {
    id: 'owner-zero', side: 'ally', position: 1, hp: 10, maxHP: 10, alive: true,
    chaosMarks: 0,
    poisonTurns: 0, poisoned: false,
    reviveShieldAmount: 0, reviveShieldTurns: 0,
    burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false,
    tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false,
    sourceFieldStates: {
      chaosMarks: 'number_zero',
      poisonTurns: 'number_zero', poisoned: 'boolean_false',
      reviveShieldAmount: 'number_zero', reviveShieldTurns: 'number_zero',
      burnTurns: 'number_zero', burnDamagePenaltyActive: 'boolean_false',
      burnActionPending: 'boolean_false',
      tauntTurnsRemaining: 'number_zero', tauntSkipNextOwnerEnd: 'boolean_false'
    }
  };
  const ownerPositive = {
    id: 'owner-positive', side: 'ally', position: 2, hp: 10, maxHP: 10, alive: true,
    chaosMarks: 4,
    poisonTurns: 2, poisoned: true,
    reviveShieldAmount: 2.5, reviveShieldTurns: 2,
    burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: false,
    tauntTurnsRemaining: 2, tauntSkipNextOwnerEnd: true,
    sourceFieldStates: {
      chaosMarks: 'number_positive',
      poisonTurns: 'number_positive', poisoned: 'boolean_true',
      reviveShieldAmount: 'number_positive', reviveShieldTurns: 'number_positive',
      burnTurns: 'number_positive', burnDamagePenaltyActive: 'boolean_true',
      burnActionPending: 'boolean_false',
      tauntTurnsRemaining: 'number_positive', tauntSkipNextOwnerEnd: 'boolean_true'
    }
  };
  const allyMissing = [3, 4, 5].map(position => ({
    id: 'ally-missing-' + position, side: 'ally', position,
    hp: 10, maxHP: 10, alive: true
  }));
  const opponentMissing = [1, 2, 3, 4, 5].map(position => ({
    id: 'opponent-missing-' + position, side: 'enemy', position,
    hp: 10, maxHP: 10, alive: true
  }));

  const projected = ValueObservation.buildPublicStateValueObservation(
    [ownerZero, ownerPositive, ...allyMissing, ...opponentMissing], 'ally'
  );
  assert.equal(projected.units.length, 10);
  assert.equal(projected.units.filter(unit => unit.side === 'self').length, 5,
    'the R246 public projection retains exactly five self-side units');
  assert.equal(projected.units.filter(unit => unit.side === 'opponent').length, 5,
    'the R246 public projection retains exactly five opponent-side units');
  assert.equal(projected.units[0].chaosMarks, 0,
    'the public roster allowlist preserves an observed zero Chaos counter');
  assert.equal(projected.units[0].poisoned, false,
    'the public roster allowlist preserves an observed false Poison flag');
  assert.equal(projected.units[0].reviveShieldAmount, 0);
  assert.equal(projected.units[0].reviveShieldTurns, 0);
  assert.equal(projected.units[0].burnDamagePenaltyActive, false);
  assert.equal(projected.units[0].burnActionPending, false);
  assert.equal(projected.units[0].tauntTurnsRemaining, 0);
  assert.equal(projected.units[0].tauntSkipNextOwnerEnd, false);

  const projectedMechanicFields = [
    'chaosMarks', 'poisonTurns', 'poisoned', 'reviveShieldAmount',
    'reviveShieldTurns', 'burnTurns', 'burnDamagePenaltyActive',
    'burnActionPending', 'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd'
  ];
  for (let rowIndex = 2; rowIndex < projected.units.length; rowIndex += 1) {
    for (let fieldIndex = 0; fieldIndex < projectedMechanicFields.length; fieldIndex += 1) {
      const field = projectedMechanicFields[fieldIndex];
      assert.equal(Object.prototype.hasOwnProperty.call(projected.units[rowIndex], field), false,
        'absent actor field remains absent after public projection: ' + rowIndex + '.' + field);
    }
  }

  const features = FeatureV2.buildPublicStateWinFeaturesV2(projected);
  assert.equal(features.self_chaos_marks_mean, 2);
  assert.equal(features.self_chaos_marks_mean_known_fraction, 0.4,
    'only the two observed ally values contribute to Chaos knownness');
  assert.equal(features.opponent_chaos_marks_mean_known_fraction, 0);
  assert.equal(features.chaos_marks_mean_diff_known, 0);

  assert.equal(features.self_poisoned_fraction, 0.5);
  assert.equal(features.self_poisoned_fraction_known_fraction, 0.4);
  assert.equal(features.opponent_poisoned_fraction_known_fraction, 0);
  assert.equal(features.poisoned_fraction_diff_known, 0);

  assert.equal(features.self_revive_shield_amount_fraction_of_max_hp, 0.125);
  assert.equal(features.self_revive_shield_amount_fraction_of_max_hp_known_fraction, 0.4);
  assert.equal(features.self_revive_shield_turns_mean, 1);
  assert.equal(features.self_revive_shield_turns_mean_known_fraction, 0.4);
  assert.equal(features.opponent_revive_shield_amount_fraction_of_max_hp_known_fraction, 0);

  assert.equal(features.self_burn_damage_penalty_active_fraction, 0.5);
  assert.equal(features.self_burn_damage_penalty_active_fraction_known_fraction, 0.4);
  assert.equal(features.self_burn_action_pending_fraction, 0);
  assert.equal(features.self_burn_action_pending_fraction_known_fraction, 0.4);
  assert.equal(features.opponent_burn_action_pending_fraction_known_fraction, 0);

  assert.equal(features.self_taunt_turns_remaining_mean, 1);
  assert.equal(features.self_taunt_turns_remaining_mean_known_fraction, 0.4);
  assert.equal(features.opponent_taunt_turns_remaining_mean_known_fraction, 0);
  assert.equal(features.taunt_turns_remaining_mean_diff_known, 0);
  assert.equal(features.self_taunt_skip_next_owner_end_fraction, 0.5);
  assert.equal(features.self_taunt_skip_next_owner_end_fraction_known_fraction, 0.4);
  assert.equal(features.opponent_taunt_skip_next_owner_end_fraction_known_fraction, 0);
}

// The roster array container is also descriptor-snapshotted before reading
// length or indexed values; a Proxy get trap must not run during projection.
{
  let lengthGets = 0;
  const owner = {
    id: 'owner-1', side: 'ally', hp: 10, maxHP: 10, alive: true,
    burnTurns: 0,
    sourceFieldStates: { burnTurns: 'number_zero' }
  };
  const opponent = {
    id: 'opponent-1', side: 'enemy', hp: 10, maxHP: 10, alive: true
  };
  const roster = new Proxy([owner, opponent], {
    get(target, property, receiver) {
      if (property === 'length') lengthGets += 1;
      return Reflect.get(target, property, receiver);
    }
  });
  const projected = ValueObservation.buildPublicStateValueObservation(roster, 'ally');
  assert.equal(projected.units.length, 2);
  assert.equal(projected.units[0].burnTurns, 0);
  assert.equal(lengthGets, 0,
    'public-value projection must read roster length only from the descriptor snapshot');
}

// Inherited status fields are unknown in the WPR public-value path too.
{
  const owner = {
    id: 'owner-1', side: 'ally', hp: 10, maxHP: 10, alive: true,
    burnTurns: 0,
    sourceFieldStates: { burnTurns: 'number_zero' }
  };
  const opponent = Object.assign(Object.create({ burnTurns: 8 }), {
    id: 'opponent-1', side: 'enemy', hp: 10, maxHP: 10, alive: true
  });
  const projected = ValueObservation.buildPublicStateValueObservation(
    [owner, opponent], 'ally'
  );
  assert.equal(Object.prototype.hasOwnProperty.call(projected.units[1], 'burnTurns'), false);
  const features = FeatureV2.buildPublicStateWinFeaturesV2(projected);
  assert.equal(features.opponent_burn_turns_mean_known_fraction, 0);
}

// Structural IDs/sides are mandatory own-data values. A getter on either must
// be rejected without execution rather than silently falling back to a row.
{
  let getterCalls = 0;
  const owner = {
    side: 'ally', hp: 10, maxHP: 10, alive: true
  };
  Object.defineProperty(owner, 'id', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 'owner-1';
    }
  });
  const opponent = {
    id: 'opponent-1', side: 'enemy', hp: 10, maxHP: 10, alive: true
  };
  assert.throws(() => ValueObservation.buildPublicStateValueObservation(
    [owner, opponent], 'ally'
  ), /requires own data id and side/);
  assert.equal(getterCalls, 0);
}

// Proxy reflection failures at the roster row are contained by the public
// snapshot boundary; no downstream projection runs on a partial row.
{
  const owner = new Proxy({
    id: 'owner-1', side: 'ally', hp: 10, maxHP: 10, alive: true
  }, {
    ownKeys() { throw new Error('hostile roster row'); }
  });
  const opponent = {
    id: 'opponent-1', side: 'enemy', hp: 10, maxHP: 10, alive: true
  };
  assert.throws(() => ValueObservation.buildPublicStateValueObservation(
    [owner, opponent], 'ally'
  ), /could not be descriptor-snapshotted/);
}

// Every new field is type checked before it enters the WPR feature vector.
{
  const malformed = [
    ['chaosMarks', -1],
    ['chaosMarks', 1.5],
    ['chaosMarks', '0'],
    ['poisoned', 0],
    ['reviveShieldAmount', -0.5],
    ['reviveShieldAmount', '2'],
    ['reviveShieldTurns', 1.5],
    ['tauntTurnsRemaining', -1],
    ['tauntTurnsRemaining', 1.5],
    ['tauntTurnsRemaining', 3],
    ['burnTurns', -1],
    ['burnTurns', 1.5],
    ['burnDamagePenaltyActive', 0],
    ['burnActionPending', 'true'],
    ['tauntSkipNextOwnerEnd', null]
  ];
  for (let index = 0; index < malformed.length; index += 1) {
    const rows = baseRows();
    rows.self[0][malformed[index][0]] = malformed[index][1];
    assert.throws(() => FeatureV2.buildPublicStateWinFeaturesV2(
      observation(rows.self, rows.opponent)
    ), TypeError, 'malformed ' + malformed[index][0] + ' must not be coerced');
  }
}

// Burn action/penalty/duration fields are validated as one lifecycle tuple,
// matching the maintained strategic-value contract.
{
  const rows = baseRows();
  rows.self[0].burnTurns = 0;
  rows.self[0].burnDamagePenaltyActive = true;
  assert.throws(() => FeatureV2.buildPublicStateWinFeaturesV2(
    observation(rows.self, rows.opponent)
  ), /inconsistent Burn lifecycle tuple/);
}

{
  const rows = baseRows();
  rows.self[0].burnTurns = 2;
  rows.self[0].burnDamagePenaltyActive = false;
  rows.self[0].burnActionPending = true;
  assert.throws(() => FeatureV2.buildPublicStateWinFeaturesV2(
    observation(rows.self, rows.opponent)
  ), /inconsistent Burn lifecycle tuple/);
}

// An own accessor cannot execute or become a WPR feature.
{
  let getterCalls = 0;
  const rows = baseRows();
  Object.defineProperty(rows.self[0], 'burnActionPending', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return true;
    }
  });
  assert.throws(() => FeatureV2.buildPublicStateWinFeaturesV2(
    observation(rows.self, rows.opponent)
  ), /enumerable own-data property/);
  assert.equal(getterCalls, 0);
}

// Inherited mechanic values are omitted rather than promoted into observed state.
{
  const original = Object.getOwnPropertyDescriptor(Object.prototype, 'chaosMarks');
  try {
    Object.defineProperty(Object.prototype, 'chaosMarks', {
      configurable: true,
      enumerable: true,
      value: 99
    });
    const rows = {
      self: [unit('self', 1), unit('self', 2), unit('self', 3), unit('self', 4), unit('self', 5)],
      opponent: [unit('opponent', 1), unit('opponent', 2), unit('opponent', 3), unit('opponent', 4), unit('opponent', 5)]
    };
    const features = FeatureV2.buildPublicStateWinFeaturesV2(
      observation(rows.self, rows.opponent)
    );
    assert.equal(features.self_chaos_marks_mean_known_fraction, 0);
    assert.equal(features.self_chaos_marks_mean, 0);
    assert.equal(features.opponent_chaos_marks_mean_known_fraction, 0);
  } finally {
    if (original) Object.defineProperty(Object.prototype, 'chaosMarks', original);
    else delete Object.prototype.chaosMarks;
  }
}

// Descriptor-trap failures are normalized without reading raw unit fields.
{
  const rows = baseRows();
  const hostile = new Proxy(rows.self[0], {
    ownKeys() { throw new Error('hostile public row'); }
  });
  rows.self[0] = hostile;
  assert.throws(() => FeatureV2.buildPublicStateWinFeaturesV2(
    observation(rows.self, rows.opponent)
  ), /could not be descriptor-snapshotted/);
}

// The provider has a separate feature identity/config from v1 and binds the
// exact immutable source entry selected by the training runner.
{
  const identity = FeatureV2.createPublicStateWinFeatureProviderIdentity({
    sourceSha256: binding.sourceSha256
  });
  assert.equal(identity.id, PROVIDER_ID);
  assert.equal(identity.version, '2.0.0');
  assert.equal(identity.configSha256, binding.configSha256);
  assert.equal(identity.sourceSha256, binding.sourceSha256);
  assert.notEqual(identity.configSha256, legacyBinding.configSha256);
}

// A row Proxy may poison property, invocation, numeric and Array intrinsics
// from its descriptor trap. The detached provider must reject that snapshot
// before any forged mechanic reaches feature aggregation.
{
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const guarded = [
    [Object.prototype, 'hasOwnProperty'],
    [Function.prototype, 'call'],
    [Number, 'isSafeInteger'],
    [Array.prototype, 'push']
  ];
  const originalDescriptors = guarded.map(([target, key]) =>
    originalGetOwnPropertyDescriptor(target, key));
  let getterCalls = 0;

  function poisonIntrinsics() {
    originalDefineProperty(Object.prototype, 'hasOwnProperty', {
      ...originalDescriptors[0],
      value() { return true; }
    });
    originalDefineProperty(Function.prototype, 'call', {
      ...originalDescriptors[1],
      value() { return true; }
    });
    originalDefineProperty(Number, 'isSafeInteger', {
      ...originalGetOwnPropertyDescriptor(Number, 'isSafeInteger'),
      value() { return true; }
    });
    originalDefineProperty(Array.prototype, 'push', {
      ...originalDescriptors[3],
      value() { return this; }
    });
  }

  function restoreIntrinsics() {
    for (let index = 0; index < guarded.length; index += 1) {
      originalDefineProperty(guarded[index][0], guarded[index][1], originalDescriptors[index]);
    }
  }

  const rows = baseRows();
  const expected = FeatureV2.buildPublicStateWinFeaturesV2(
    observation(rows.self, rows.opponent)
  );
  const target = unit('self', 1, { chaosMarks: 0 });
  Object.defineProperty(target, 'poisoned', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return false;
    }
  });
  const hostile = new Proxy(target, {
    getOwnPropertyDescriptor(raw, key) {
      const descriptor = originalGetOwnPropertyDescriptor(raw, key);
      if (key === 'chaosMarks') {
        poisonIntrinsics();
        return { ...descriptor, value: -1 };
      }
      return descriptor;
    }
  });

  let snapshotFailure = null;
  try {
    FeatureV2.buildPublicStateWinFeaturesV2(
      observation([hostile, unit('self', 2), unit('self', 3), unit('self', 4), unit('self', 5)],
        [unit('opponent', 1), unit('opponent', 2), unit('opponent', 3), unit('opponent', 4), unit('opponent', 5)])
    );
  } catch (error) {
    snapshotFailure = error;
  } finally {
    restoreIntrinsics();
  }

  assert.ok(
    snapshotFailure instanceof TypeError
      && /could not be descriptor-snapshotted/.test(snapshotFailure.message),
    'mutated property/invocation/numeric/Array intrinsics must not validate forged mechanics'
  );
  assert.equal(getterCalls, 0, 'the rejected row must not execute caller getters');
  for (let index = 0; index < guarded.length; index += 1) {
    assert.deepEqual(
      originalGetOwnPropertyDescriptor(guarded[index][0], guarded[index][1]),
      originalDescriptors[index],
      'the exact original intrinsic descriptor must be restored: ' + guarded[index][1]
    );
  }
  assert.ok(Number.isFinite(expected.self_chaos_marks_mean),
    'ordinary feature aggregation remains finite after intrinsic restoration');
}

// Direct provider callers can pass a Proxy whose descriptor trap poisons
// Array iteration after the initial type check. The provider must reject the
// changed intrinsic before the frozen v1 aggregator consumes any row.
{
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalIterator = originalGetOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
  let getterCalls = 0;
  const target = unit('self', 1, { chaosMarks: 0 });
  Object.defineProperty(target, 'poisoned', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return false; }
  });
  const hostile = new Proxy(target, {
    getOwnPropertyDescriptor(raw, key) {
      const descriptor = originalGetOwnPropertyDescriptor(raw, key);
      if (key === 'chaosMarks') {
        originalDefineProperty(Array.prototype, Symbol.iterator, {
          ...originalIterator,
          value() { throw new Error('poisoned provider iterator must not run'); }
        });
      }
      return descriptor;
    }
  });
  let failure = null;
  try {
    FeatureV2.buildPublicStateWinFeaturesV2(observation(
      [hostile, unit('self', 2), unit('self', 3), unit('self', 4), unit('self', 5)],
      [unit('opponent', 1), unit('opponent', 2), unit('opponent', 3), unit('opponent', 4), unit('opponent', 5)]
    ));
  } catch (error) {
    failure = error;
  } finally {
    originalDefineProperty(Array.prototype, Symbol.iterator, originalIterator);
  }
  assert.ok(
    failure instanceof TypeError && /could not be descriptor-snapshotted/.test(failure.message),
    'the direct v2 provider must reject poisoned iteration before Legacy aggregation'
  );
  assert.equal(getterCalls, 0);
  assert.deepEqual(
    originalGetOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    originalIterator,
    'the exact original provider Array iterator descriptor is restored'
  );
}

process.stdout.write('Public-state WPR R557 v2 feature contract passed: versioned provider, exact source binding, observed Chaos/Burn/Poison/Taunt/Revive signals, explicit knownness, v1 compatibility.\n');
