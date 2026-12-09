
'use strict';

// Feature contract connecting the move engine to a future policy-aware WPR
// model. It is intentionally not injected into the frozen v1.2 predictor:
// that artifact was not trained on policy-search features.

function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function summarizePolicy(policy, label) {
  if (!policy || !['strategic_attack_selection', 'strategic_move_selection'].includes(policy.task) || !Array.isArray(policy.rankedActions)
      || policy.rankedActions.length === 0) {
    throw new TypeError(`${label} must be a nonempty strategic move-selection result`);
  }
  const ranked = policy.rankedActions;
  const best = ranked[0];
  const second = ranked[1] || null;
  const initial = finiteOrNull(policy.initialUtility);
  const bestDecision = finiteOrNull(best.decisionScore);
  const secondDecision = second ? finiteOrNull(second.decisionScore) : null;
  const expected = finiteOrNull(best.luck?.sampling?.expectedUtility);
  const sd = finiteOrNull(best.luck?.sampling?.standardDeviation);
  return {
    bestMoveDelta: initial == null || bestDecision == null ? null : bestDecision - initial,
    runnerUpMoveDelta: initial == null || secondDecision == null ? null : secondDecision - initial,
    moveMargin: bestDecision == null || secondDecision == null ? null : bestDecision - secondDecision,
    bestExpectedLuckDelta: initial == null || expected == null ? null : expected - initial,
    bestLuckStandardDeviation: sd,
    legalActionCount: ranked.length,
    luckComplete: best.luck?.sampling?.rankingEligible === true,
    searchDepth: Number.isInteger(best.search?.depth) ? best.search.depth : 0,
    searchEnabled: policy.search?.status === 'enabled',
    bestMove: best.action ? {
      skill: best.action.skill || null,
      targetClass: best.deterministic?.classMatchup?.targetClass || best.deterministic?.classMatchup?.targetClasses?.[0] || null,
      actorClass: best.deterministic?.classMatchup?.actorClass || null,
      skillFamily: best.deterministic?.classMatchup?.skillFamily || null,
      kind: best.action.kind || null
    } : null
  };
}

/**
 * Build side-symmetric, match-level policy features from both sides' legal-move
 * evaluations. These are candidate WPR training features, not a probability.
 */
function buildPolicyWinFeatures({ allyPolicy, enemyPolicy }) {
  const ally = summarizePolicy(allyPolicy, 'allyPolicy');
  const enemy = summarizePolicy(enemyPolicy, 'enemyPolicy');
  const diff = (a, b) => a == null || b == null ? null : a - b;
  return {
    schemaVersion: 'policy_win_features_v1',
    modelIntegrationStatus: 'feature_contract_only_current_wpr_not_trained_on_these_features',
    features: {
      ally_best_move_delta: ally.bestMoveDelta,
      enemy_best_move_delta: enemy.bestMoveDelta,
      best_move_delta_diff: diff(ally.bestMoveDelta, enemy.bestMoveDelta),
      ally_move_margin: ally.moveMargin,
      enemy_move_margin: enemy.moveMargin,
      move_margin_diff: diff(ally.moveMargin, enemy.moveMargin),
      ally_best_expected_luck_delta: ally.bestExpectedLuckDelta,
      enemy_best_expected_luck_delta: enemy.bestExpectedLuckDelta,
      expected_luck_delta_diff: diff(ally.bestExpectedLuckDelta, enemy.bestExpectedLuckDelta),
      ally_best_luck_sd: ally.bestLuckStandardDeviation,
      enemy_best_luck_sd: enemy.bestLuckStandardDeviation,
      luck_sd_diff: diff(ally.bestLuckStandardDeviation, enemy.bestLuckStandardDeviation),
      ally_legal_action_count: ally.legalActionCount,
      enemy_legal_action_count: enemy.legalActionCount,
      legal_action_count_diff: ally.legalActionCount - enemy.legalActionCount,
      ally_search_depth: ally.searchDepth,
      enemy_search_depth: enemy.searchDepth,
      search_depth_diff: ally.searchDepth - enemy.searchDepth,
      ally_luck_complete: ally.luckComplete ? 1 : 0,
      enemy_luck_complete: enemy.luckComplete ? 1 : 0,
      both_luck_complete: ally.luckComplete && enemy.luckComplete ? 1 : 0,
      ally_search_enabled: ally.searchEnabled ? 1 : 0,
      enemy_search_enabled: enemy.searchEnabled ? 1 : 0
    },
    diagnostics: { ally, enemy }
  };
}


const Learning = __require('training/pipeline/engine_selfplay_learning.js');

const PUBLIC_STATE_WIN_FEATURE_SCHEMA = 'veyra.plan07.public_state_win_features.r557.v1';
const PUBLIC_STATE_WIN_OBSERVATION_SCHEMA = 'veyra_public_state_value_observation_v3';
const PUBLIC_STATE_WIN_FEATURE_PROVIDER_ID = 'veyra-public-state-win-features';
const PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION = '1.0.0';
const PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY_SCHEMA =
  'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1';

const SIDE_CORE_METRICS = Object.freeze([
  'unit_count',
  'alive_fraction',
  'hp_fraction_mean',
  'hp_fraction_min',
  'shield_fraction_of_max_hp',
  'shield_known_fraction',
  'tokens_fraction_mean',
  'tokens_known_fraction',
  'resource_fraction_mean',
  'resource_known_fraction'
]);

const OPTIONAL_PUBLIC_METRICS = Object.freeze([
  Object.freeze({ field: 'damageDealt', name: 'damage_dealt_per_max_hp_mean', kind: 'per_max_hp' }),
  Object.freeze({ field: 'poisonTurns', name: 'poison_turns_mean', kind: 'mean', integer: true }),
  Object.freeze({ field: 'bleedStacks', name: 'bleed_stacks_mean', kind: 'mean', integer: true }),
  Object.freeze({ field: 'bleedTurns', name: 'bleed_turns_mean', kind: 'mean', integer: true }),
  Object.freeze({ field: 'burnTurns', name: 'burn_turns_mean', kind: 'mean', integer: true }),
  Object.freeze({ field: 'stunTurns', name: 'stun_turns_mean', kind: 'mean', integer: true }),
  Object.freeze({ field: 'tauntTurnsRemaining', name: 'taunt_turns_remaining_mean', kind: 'mean', integer: true }),
  Object.freeze({ field: 'debuffCount', name: 'debuff_count_mean', kind: 'mean', integer: true })
]);

const SIDE_IDS = Object.freeze(['self', 'opponent']);
const DIFFERENCE_METRICS = Object.freeze([
  'alive_fraction',
  'hp_fraction_mean',
  'shield_fraction_of_max_hp',
  'tokens_fraction_mean',
  'resource_fraction_mean',
  ...OPTIONAL_PUBLIC_METRICS.map(metric => metric.name)
]);

const PUBLIC_STATE_WIN_FEATURE_NAMES = Object.freeze((() => {
  const names = [];
  for (const side of SIDE_IDS) {
    for (const metric of SIDE_CORE_METRICS) names.push(`${side}_${metric}`);
    for (const metric of OPTIONAL_PUBLIC_METRICS) {
      names.push(`${side}_${metric.name}`);
      names.push(`${side}_${metric.name}_known_fraction`);
    }
  }
  for (const metric of DIFFERENCE_METRICS) {
    names.push(`${metric}_diff`);
    if (metric === 'shield_fraction_of_max_hp' || metric === 'tokens_fraction_mean'
        || metric === 'resource_fraction_mean'
        || OPTIONAL_PUBLIC_METRICS.some(row => row.name === metric)) {
      names.push(`${metric}_diff_known`);
    }
  }
  return names;
})());

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const PUBLIC_STATE_WIN_FEATURE_CONFIG = deepFreeze({
  schema: PUBLIC_STATE_WIN_FEATURE_SCHEMA,
  version: PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION,
  observationSchema: PUBLIC_STATE_WIN_OBSERVATION_SCHEMA,
  perspective: 'self_relative_self_and_opponent_units',
  supportedTeamSizes: [1, 5],
  requiredUnitFields: ['hp', 'maxHP', 'alive'],
  optionalNumericFields: [
    'shield', 'tokens', 'tokensMax', 'resource', 'resourceMax',
    'damageDealt', 'poisonTurns', 'bleedStacks', 'bleedTurns',
    'burnTurns', 'stunTurns', 'tauntTurnsRemaining', 'debuffCount'
  ],
  featureNames: PUBLIC_STATE_WIN_FEATURE_NAMES,
  normalization: {
    hp: 'per_unit_hp_divided_by_positive_maxHP_then_mean/minimum',
    shield: 'sum_of_known_shield_divided_by_sum_of_corresponding_maxHP',
    tokens: 'mean_of_known_per_unit_tokens_divided_by_tokensMax',
    resource: 'mean_of_known_per_unit_resource_divided_by_resourceMax',
    damageDealt: 'mean_of_known_per_unit_damageDealt_divided_by_maxHP',
    counters: 'mean_of_known_per_unit_nonnegative_counter_values'
  },
  missingness: 'optional_value_features_use_zero_placeholder_only_with_explicit_known_fraction; unknown_is_not_asserted_zero',
  exclusions: [
    'unit IDs and participant/account identity',
    'actor-private combat statistics and hidden opponent state',
    'class/role vocabularies, skill/equipment/build inventories',
    'effect labels, effect source/owner/lifecycle semantics',
    'legal-action/search outputs, policy-selection diagnostics',
    'turn/history cursor fields and timestamps'
  ]
});

function finiteNonnegative(value, label, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0
      || (integer && !Number.isInteger(value))) {
    throw new TypeError(`${label} must be an explicit finite nonnegative${integer ? ' integer' : ' number'}`);
  }
  return value;
}

function requiredPublicUnit(unit, index) {
  if (!unit || typeof unit !== 'object' || Array.isArray(unit)) {
    throw new TypeError(`public state units[${index}] must be an object`);
  }
  if (Object.prototype.hasOwnProperty.call(unit, 'id')
      || Object.prototype.hasOwnProperty.call(unit, 'actorPrivate')
      || Object.prototype.hasOwnProperty.call(unit, 'playerId')
      || Object.prototype.hasOwnProperty.call(unit, 'userId')) {
    throw new TypeError(`public state units[${index}] crossed the structural public projection boundary`);
  }
  if (typeof unit.side !== 'string' || !SIDE_IDS.includes(unit.side)
      || typeof unit.ref !== 'string' || !new RegExp(`^${unit.side}:[1-9][0-9]*
'use strict';

// Feature contract connecting the move engine to a future policy-aware WPR
// model. It is intentionally not injected into the frozen v1.2 predictor:
// that artifact was not trained on policy-search features.

function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function summarizePolicy(policy, label) {
  if (!policy || !['strategic_attack_selection', 'strategic_move_selection'].includes(policy.task) || !Array.isArray(policy.rankedActions)
      || policy.rankedActions.length === 0) {
    throw new TypeError(`${label} must be a nonempty strategic move-selection result`);
  }
  const ranked = policy.rankedActions;
  const best = ranked[0];
  const second = ranked[1] || null;
  const initial = finiteOrNull(policy.initialUtility);
  const bestDecision = finiteOrNull(best.decisionScore);
  const secondDecision = second ? finiteOrNull(second.decisionScore) : null;
  const expected = finiteOrNull(best.luck?.sampling?.expectedUtility);
  const sd = finiteOrNull(best.luck?.sampling?.standardDeviation);
  return {
    bestMoveDelta: initial == null || bestDecision == null ? null : bestDecision - initial,
    runnerUpMoveDelta: initial == null || secondDecision == null ? null : secondDecision - initial,
    moveMargin: bestDecision == null || secondDecision == null ? null : bestDecision - secondDecision,
    bestExpectedLuckDelta: initial == null || expected == null ? null : expected - initial,
    bestLuckStandardDeviation: sd,
    legalActionCount: ranked.length,
    luckComplete: best.luck?.sampling?.rankingEligible === true,
    searchDepth: Number.isInteger(best.search?.depth) ? best.search.depth : 0,
    searchEnabled: policy.search?.status === 'enabled',
    bestMove: best.action ? {
      skill: best.action.skill || null,
      targetClass: best.deterministic?.classMatchup?.targetClass || best.deterministic?.classMatchup?.targetClasses?.[0] || null,
      actorClass: best.deterministic?.classMatchup?.actorClass || null,
      skillFamily: best.deterministic?.classMatchup?.skillFamily || null,
      kind: best.action.kind || null
    } : null
  };
}

/**
 * Build side-symmetric, match-level policy features from both sides' legal-move
 * evaluations. These are candidate WPR training features, not a probability.
 */
function buildPolicyWinFeatures({ allyPolicy, enemyPolicy }) {
  const ally = summarizePolicy(allyPolicy, 'allyPolicy');
  const enemy = summarizePolicy(enemyPolicy, 'enemyPolicy');
  const diff = (a, b) => a == null || b == null ? null : a - b;
  return {
    schemaVersion: 'policy_win_features_v1',
    modelIntegrationStatus: 'feature_contract_only_current_wpr_not_trained_on_these_features',
    features: {
      ally_best_move_delta: ally.bestMoveDelta,
      enemy_best_move_delta: enemy.bestMoveDelta,
      best_move_delta_diff: diff(ally.bestMoveDelta, enemy.bestMoveDelta),
      ally_move_margin: ally.moveMargin,
      enemy_move_margin: enemy.moveMargin,
      move_margin_diff: diff(ally.moveMargin, enemy.moveMargin),
      ally_best_expected_luck_delta: ally.bestExpectedLuckDelta,
      enemy_best_expected_luck_delta: enemy.bestExpectedLuckDelta,
      expected_luck_delta_diff: diff(ally.bestExpectedLuckDelta, enemy.bestExpectedLuckDelta),
      ally_best_luck_sd: ally.bestLuckStandardDeviation,
      enemy_best_luck_sd: enemy.bestLuckStandardDeviation,
      luck_sd_diff: diff(ally.bestLuckStandardDeviation, enemy.bestLuckStandardDeviation),
      ally_legal_action_count: ally.legalActionCount,
      enemy_legal_action_count: enemy.legalActionCount,
      legal_action_count_diff: ally.legalActionCount - enemy.legalActionCount,
      ally_search_depth: ally.searchDepth,
      enemy_search_depth: enemy.searchDepth,
      search_depth_diff: ally.searchDepth - enemy.searchDepth,
      ally_luck_complete: ally.luckComplete ? 1 : 0,
      enemy_luck_complete: enemy.luckComplete ? 1 : 0,
      both_luck_complete: ally.luckComplete && enemy.luckComplete ? 1 : 0,
      ally_search_enabled: ally.searchEnabled ? 1 : 0,
      enemy_search_enabled: enemy.searchEnabled ? 1 : 0
    },
    diagnostics: { ally, enemy }
  };
}

).test(unit.ref)) {
    throw new TypeError(`public state units[${index}] requires a side-relative structural reference`);
  }
  const hp = finiteNonnegative(unit.hp, `public state units[${index}].hp`);
  const maxHP = finiteNonnegative(unit.maxHP, `public state units[${index}].maxHP`);
  if (maxHP <= 0) throw new TypeError(`public state units[${index}].maxHP must be positive`);
  if (hp > maxHP) throw new TypeError(`public state units[${index}].hp exceeds maxHP`);
  if (typeof unit.alive !== 'boolean' || unit.alive !== (hp > 0)) {
    throw new TypeError(`public state units[${index}].alive must agree with positive HP`);
  }
  for (const metric of OPTIONAL_PUBLIC_METRICS) {
    if (Object.prototype.hasOwnProperty.call(unit, metric.field)) {
      finiteNonnegative(unit[metric.field], `public state units[${index}].${metric.field}`, metric.integer === true);
    }
  }
  for (const field of ['shield', 'tokens', 'tokensMax', 'resource', 'resourceMax']) {
    if (Object.prototype.hasOwnProperty.call(unit, field)) {
      finiteNonnegative(unit[field], `public state units[${index}].${field}`);
    }
  }
  return { ...unit, hp, maxHP };
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function optionalMean(units, field, integer = false) {
  const values = units.filter(unit => Object.prototype.hasOwnProperty.call(unit, field))
    .map(unit => finiteNonnegative(unit[field], `public state ${field}`, integer));
  return {
    value: mean(values),
    knownFraction: values.length / units.length
  };
}

function optionalRatioMean(units, valueField, maxField) {
  const values = [];
  for (const unit of units) {
    const valueKnown = Object.prototype.hasOwnProperty.call(unit, valueField);
    const maxKnown = Object.prototype.hasOwnProperty.call(unit, maxField);
    if (!valueKnown && !maxKnown) continue;
    if (valueKnown) finiteNonnegative(unit[valueField], `public state ${valueField}`);
    if (maxKnown) finiteNonnegative(unit[maxField], `public state ${maxField}`);
    if (!valueKnown || !maxKnown || unit[maxField] <= 0) continue;
    values.push(unit[valueField] / unit[maxField]);
  }
  return {
    value: mean(values),
    knownFraction: values.length / units.length
  };
}

function optionalPerMaxHP(units, field) {
  const values = units.filter(unit => Object.prototype.hasOwnProperty.call(unit, field));
  const totalMaxHP = values.reduce((sum, unit) => sum + unit.maxHP, 0);
  return {
    value: totalMaxHP > 0
      ? values.reduce((sum, unit) => sum + finiteNonnegative(unit[field], `public state ${field}`), 0) / totalMaxHP
      : 0,
    knownFraction: values.length / units.length
  };
}

function summarizePublicSide(units, side) {
  if (!units.length) throw new TypeError(`public state has no ${side} units`);
  const totalMaxHP = units.reduce((sum, unit) => sum + unit.maxHP, 0);
  const hpFractions = units.map(unit => unit.hp / unit.maxHP);
  const shield = optionalPerMaxHP(units, 'shield');
  const tokens = optionalRatioMean(units, 'tokens', 'tokensMax');
  const resource = optionalRatioMean(units, 'resource', 'resourceMax');
  const output = {
    unit_count: units.length,
    alive_fraction: units.filter(unit => unit.alive).length / units.length,
    hp_fraction_mean: mean(hpFractions),
    hp_fraction_min: Math.min(...hpFractions),
    shield_fraction_of_max_hp: shield.value,
    shield_known_fraction: shield.knownFraction,
    tokens_fraction_mean: tokens.value,
    tokens_known_fraction: tokens.knownFraction,
    resource_fraction_mean: resource.value,
    resource_known_fraction: resource.knownFraction
  };
  const damage = optionalPerMaxHP(units, 'damageDealt');
  output.damage_dealt_per_max_hp_mean = damage.value;
  output.damage_dealt_per_max_hp_mean_known_fraction = damage.knownFraction;
  for (const metric of OPTIONAL_PUBLIC_METRICS.filter(row => row.kind === 'mean')) {
    const result = optionalMean(units, metric.field, metric.integer === true);
    output[metric.name] = result.value;
    output[`${metric.name}_known_fraction`] = result.knownFraction;
  }
  return output;
}

/**
 * Build deterministic numeric WPR features from the R273 side-relative public
 * state observation. Optional projected fields stay explicitly unknown through
 * their known-fraction features; this provider never consumes raw roster objects.
 */
function buildPublicStateWinFeatures(observation) {
  if (!observation || typeof observation !== 'object' || Array.isArray(observation)
      || observation.schema !== PUBLIC_STATE_WIN_OBSERVATION_SCHEMA
      || observation.perspectiveSide !== 'self' || !Array.isArray(observation.units)) {
    throw new TypeError(`observation must be a ${PUBLIC_STATE_WIN_OBSERVATION_SCHEMA} public state`);
  }
  const seenRefs = new Set();
  const units = observation.units.map((unit, index) => {
    const validated = requiredPublicUnit(unit, index);
    if (seenRefs.has(validated.ref)) throw new TypeError('public state contains duplicate structural unit references');
    seenRefs.add(validated.ref);
    return validated;
  });
  const self = units.filter(unit => unit.side === 'self');
  const opponent = units.filter(unit => unit.side === 'opponent');
  if (self.length !== opponent.length || ![1, 5].includes(self.length)) {
    throw new TypeError('public state must contain a supported balanced 1v1 or 5v5 roster');
  }
  const sideSummary = {
    self: summarizePublicSide(self, 'self'),
    opponent: summarizePublicSide(opponent, 'opponent')
  };
  const features = {};
  for (const side of SIDE_IDS) {
    const summary = sideSummary[side];
    for (const metric of SIDE_CORE_METRICS) features[`${side}_${metric}`] = summary[metric];
    for (const metric of OPTIONAL_PUBLIC_METRICS) {
      features[`${side}_${metric.name}`] = summary[metric.name];
      features[`${side}_${metric.name}_known_fraction`] = summary[`${metric.name}_known_fraction`];
    }
  }
  for (const metric of DIFFERENCE_METRICS) {
    const knownMetric = metric === 'shield_fraction_of_max_hp' || metric === 'tokens_fraction_mean'
      || metric === 'resource_fraction_mean'
      || OPTIONAL_PUBLIC_METRICS.some(row => row.name === metric);
    const selfValue = sideSummary.self[metric];
    const opponentValue = sideSummary.opponent[metric];
    const selfKnown = knownMetric ? sideSummary.self[`${metric}_known_fraction`] : 1;
    const opponentKnown = knownMetric ? sideSummary.opponent[`${metric}_known_fraction`] : 1;
    const bothKnown = selfKnown > 0 && opponentKnown > 0;
    features[`${metric}_diff`] = bothKnown ? selfValue - opponentValue : 0;
    if (knownMetric) features[`${metric}_diff_known`] = bothKnown ? 1 : 0;
  }
  const ordered = {};
  for (const name of PUBLIC_STATE_WIN_FEATURE_NAMES) {
    if (!Object.prototype.hasOwnProperty.call(features, name) || !Number.isFinite(features[name])) {
      throw new TypeError(`public state WPR feature ${name} is missing or non-finite`);
    }
    ordered[name] = features[name];
  }
  if (Object.keys(features).length !== PUBLIC_STATE_WIN_FEATURE_NAMES.length) {
    throw new TypeError('public state WPR feature output differs from its frozen schema');
  }
  return Object.freeze(ordered);
}

function createPublicStateWinFeatureProviderIdentity({ sourceSha256 } = {}) {
  if (typeof sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(sourceSha256)) {
    throw new TypeError('sourceSha256 must be the exact registered public-state feature module digest');
  }
  return Object.freeze({
    schema: PUBLIC_STATE_WIN_FEATURE_PROVIDER_IDENTITY_SCHEMA,
    id: PUBLIC_STATE_WIN_FEATURE_PROVIDER_ID,
    version: PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION,
    configSha256: Learning.digest(PUBLIC_STATE_WIN_FEATURE_CONFIG),
    sourceSha256: sourceSha256.toLowerCase()
  });
}

module.exports = {
  buildPolicyWinFeatures,
  PUBLIC_STATE_WIN_FEATURE_SCHEMA,
  PUBLIC_STATE_WIN_FEATURE_CONFIG,
  PUBLIC_STATE_WIN_FEATURE_NAMES,
  PUBLIC_STATE_WIN_FEATURE_PROVIDER_ID,
  PUBLIC_STATE_WIN_FEATURE_PROVIDER_VERSION,
  buildPublicStateWinFeatures,
  createPublicStateWinFeatureProviderIdentity
};

