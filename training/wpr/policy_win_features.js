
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


const PublicStateWinFeatures = __require('src/strategy/public_state_win_feature_provider.js');

module.exports = Object.freeze({ buildPolicyWinFeatures, ...PublicStateWinFeatures });
