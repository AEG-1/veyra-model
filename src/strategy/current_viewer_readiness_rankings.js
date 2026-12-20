'use strict';

const ReadinessConsumer = __require('src/strategy/strategic_hypothesis_policy_consumer.js');
const LiveHypothesis = __require('src/strategy/live_hypothesis_decision.js');
const DescriptorMetadata = __require('src/actions/current_viewer_skill_descriptor_metadata.js');

const RESULT_SCHEMA = 'veyra.strategic_current_viewer_readiness_hypothesis_rankings.v2';
const RANKING_METRIC = 'highest_worst_case_policy_score_across_mechanics_worlds';

// Capture collection and comparison primitives before caller-owned descriptor
// callbacks can replace them. The data projected below is produced by the
// maintained readiness consumer, which validates all external inputs.
const SAFE_ARRAY = Array;
const SAFE_ARRAY_IS_ARRAY = Array.isArray;
const SAFE_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const SAFE_NUMBER_IS_FINITE = Number.isFinite;
const SAFE_MATH_MIN = Math.min;
const SAFE_STRING_TRIM = String.prototype.trim;
const SAFE_SET = Set;
const SAFE_SET_ADD = Set.prototype.add;
const SAFE_SET_HAS = Set.prototype.has;
const SAFE_REFLECT_APPLY = Reflect.apply;
const SAFE_ERROR = Error;
const SAFE_DEFINE_PROPERTY = Object.defineProperty;
const SAFE_OBJECT_CREATE = Object.create;
const SAFE_OBJECT_FREEZE = Object.freeze;
const SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const SAFE_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;

function setAdd(set, value) {
  SAFE_REFLECT_APPLY(SAFE_SET_ADD, set, [value]);
}

function setHas(set, value) {
  return SAFE_REFLECT_APPLY(SAFE_SET_HAS, set, [value]);
}

function safeArrayWrite(array, index, value) {
  SAFE_DEFINE_PROPERTY(array, '' + index, {
    value,
    enumerable: true,
    configurable: true,
    writable: true
  });
}

function safeArrayAppend(array, value) {
  safeArrayWrite(array, array.length, value);
}

function nonemptyString(value) {
  return typeof value === 'string'
    && SAFE_REFLECT_APPLY(SAFE_STRING_TRIM, value, []) !== '';
}

function fail(code, message) {
  const error = new SAFE_ERROR(message);
  SAFE_DEFINE_PROPERTY(error, 'code', {
    value: code,
    enumerable: true,
    configurable: true,
    writable: true
  });
  throw error;
}

function appendHandles(set, values, field, knownHandles) {
  if (!SAFE_ARRAY_IS_ARRAY(values)) {
    fail('R422_READINESS_RANKING_COVERAGE_INVALID',
      'readiness profile ' + field + ' must be an array');
  }
  for (let index = 0; index < values.length; index += 1) {
    const handle = values[index];
    if (!nonemptyString(handle)) {
      fail('R422_READINESS_RANKING_COVERAGE_INVALID',
        'readiness profile ' + field + ' contains an invalid candidate handle');
    }
    if (!setHas(knownHandles, handle) || setHas(set, handle)) {
      fail('R422_READINESS_RANKING_COVERAGE_INVALID',
        'readiness profile ' + field + ' must contain unique handles from the exact baseline candidate set');
    }
    setAdd(set, handle);
  }
}

// Stable bottom-up merge sort avoids dispatch through a page-owned Array.sort
// implementation. Equal scores retain the original deterministic scorer order.
function sortByWorstCaseScore(rows) {
  const length = rows.length;
  let source = new SAFE_ARRAY(length);
  let target = new SAFE_ARRAY(length);
  for (let index = 0; index < length; index += 1) safeArrayWrite(source, index, rows[index]);

  for (let width = 1; width < length; width *= 2) {
    for (let start = 0; start < length; start += width * 2) {
      const middle = SAFE_MATH_MIN(start + width, length);
      const end = SAFE_MATH_MIN(start + width * 2, length);
      let left = start;
      let right = middle;
      let output = start;
      while (left < middle && right < end) {
        if (source[left].worstCaseScore >= source[right].worstCaseScore) {
          safeArrayWrite(target, output, source[left]);
          left += 1;
        } else {
          safeArrayWrite(target, output, source[right]);
          right += 1;
        }
        output += 1;
      }
      while (left < middle) {
        safeArrayWrite(target, output, source[left]);
        left += 1;
        output += 1;
      }
      while (right < end) {
        safeArrayWrite(target, output, source[right]);
        right += 1;
        output += 1;
      }
    }
    const previous = source;
    source = target;
    target = previous;
  }
  return source;
}

/**
 * Expose the complete candidate ordering under each existing unweighted
 * current-viewer readiness interpretation. The maintained consumer computes
 * each candidate's robust score across mechanics worlds; this projection
 * removes candidates blocked, unknown, or unscored by the readiness profile,
 * then sorts the remaining candidates without rescoring or changing legality.
 */
function scoreStrategicMovesAcrossReadinessHypothesisRankings(options = {}) {
  const analysis = projectStrategicMovesAcrossReadinessHypothesisRankings(
    ReadinessConsumer.scoreStrategicMovesAcrossReadinessHypotheses(options));
  const bindingField = ownDataField(options, 'currentViewerModeProfileBinding');
  if (!bindingField.present) return analysis;
  const legalActionsField = ownDataField(options, 'legalActions');
  const actorIdField = ownDataField(options, 'actorId');
  return {
    ...analysis,
    currentViewerModeSensitivity: projectStrategicMovesAcrossCurrentViewerModeHypothesisRankings(
      analysis,
      {
        legalActions: legalActionsField.value,
        actorId: actorIdField.value,
        currentViewerModeProfileBinding: bindingField.value
      }
    )
  };
}

function ownDataField(record, key) {
  if (!record || typeof record !== 'object' || SAFE_ARRAY_IS_ARRAY(record)) {
    return { present: false, safe: false, value: undefined };
  }
  let descriptor;
  try {
    descriptor = SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
  } catch (_reflectionError) {
    return { present: false, safe: false, value: undefined };
  }
  if (!descriptor || !SAFE_REFLECT_APPLY(SAFE_HAS_OWN_PROPERTY, descriptor, ['value'])) {
    return { present: false, safe: true, value: undefined };
  }
  return { present: true, safe: true, value: descriptor.value };
}

function modeActionSkillName(action) {
  const skillField = ownDataField(action, 'skill');
  if (!skillField.present) return null;
  if (typeof skillField.value === 'string' && nonemptyString(skillField.value)) {
    return skillField.value;
  }
  const nameField = ownDataField(skillField.value, 'name');
  return nameField.present && typeof nameField.value === 'string'
      && nonemptyString(nameField.value)
    ? nameField.value : null;
}

function readModeObservationForCandidate(candidate, legalActions, actorId, profileBinding, mode) {
  const index = candidate && candidate.inputOrder;
  if (!SAFE_NUMBER_IS_SAFE_INTEGER(index) || index < 0 || index >= legalActions.length) {
    return { status: 'unbound', reason: 'candidate_input_ordinal_unavailable' };
  }
  let actionDescriptor;
  try {
    actionDescriptor = SAFE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(legalActions, '' + index);
  } catch (_reflectionError) {
    return { status: 'unbound', reason: 'candidate_array_uninspectable' };
  }
  if (!actionDescriptor
      || !SAFE_REFLECT_APPLY(SAFE_HAS_OWN_PROPERTY, actionDescriptor, ['value'])) {
    return { status: 'unbound', reason: 'candidate_input_ordinal_mismatch' };
  }
  const action = actionDescriptor.value;
  const actionActor = ownDataField(action, 'actorId');
  const source = ownDataField(action, 'currentViewerSkillDescriptor');
  const skillName = modeActionSkillName(action);
  if (!actionActor.present || actionActor.value !== actorId
      || !source.present || !source.value
      || typeof source.value !== 'object' || SAFE_ARRAY_IS_ARRAY(source.value)
      || !skillName) {
    return { status: 'unbound', reason: 'current_viewer_descriptor_missing_or_actor_mismatched' };
  }
  let executionIdentity;
  try {
    executionIdentity = LiveHypothesis.candidateExecutionIdentity(action);
  } catch (_identityError) {
    return { status: 'unbound', reason: 'candidate_execution_identity_unavailable' };
  }
  if (executionIdentity !== candidate.executionKey) {
    return { status: 'unbound', reason: 'candidate_execution_identity_mismatch' };
  }
  let observed;
  try {
    observed = DescriptorMetadata.readBoundCurrentViewerSkillAllowedModes(
      action, profileBinding, actorId, skillName
    );
  } catch (_readError) {
    return { status: 'unbound', reason: 'allowed_modes_reader_rejected_binding' };
  }
  if (!observed || observed.bindingStatus !== 'bound') {
    return {
      status: 'unbound',
      reason: observed && typeof observed.bindingStatus === 'string'
        ? observed.bindingStatus : 'allowed_modes_binding_unavailable'
    };
  }
  if (observed.category !== 'known' || observed.valueCount < 1) {
    return {
      status: 'unknown',
      reason: observed.category || 'allowed_modes_not_known',
      category: observed.category || 'uninspectable'
    };
  }
  const includesCurrentMode = mode === 'solo'
    ? observed.includesSolo === true
    : observed.includesTeam === true;
  // A valid list can contain labels outside the supported solo/team
  // vocabulary. An explicit supported-mode match is still positive evidence,
  // but absence of the current mode is not an exclusion when another unknown
  // label is present; its semantics remain unmodeled.
  if (!includesCurrentMode && observed.includesOther === true) {
    return {
      status: 'unknown',
      reason: 'nonstandard_mode_label',
      category: observed.category
    };
  }
  return {
    status: 'known',
    category: observed.category,
    valueCount: observed.valueCount,
    includesCurrentMode
  };
}

function rankModeCandidates(rows) {
  const sortedRows = sortByWorstCaseScore(rows);
  const candidateRankings = [];
  let previousScore = null;
  let previousRank = 0;
  for (let index = 0; index < sortedRows.length; index += 1) {
    const candidate = sortedRows[index];
    const score = candidate.worstCaseScore;
    const rankValue = index === 0 || score !== previousScore ? index + 1 : previousRank;
    safeArrayAppend(candidateRankings, {
      candidateHandle: candidate.candidateHandle,
      candidateIndex: candidate.inputOrder,
      rank: rankValue,
      worstCaseScore: score
    });
    previousScore = score;
    previousRank = rankValue;
  }
  const uniqueBest = sortedRows.length > 0
    && (sortedRows.length === 1 || sortedRows[0].worstCaseScore !== sortedRows[1].worstCaseScore);
  return {
    candidateRankings,
    bestCandidateHandle: uniqueBest ? sortedRows[0].candidateHandle : null,
    bestWorstCaseScore: uniqueBest ? sortedRows[0].worstCaseScore : null,
    tiedBest: sortedRows.length > 1 && !uniqueBest
  };
}

/**
 * Compare the existing mechanics-world scores under an informational
 * allowed_modes interpretation. The adapter-issued profile binding carries
 * the exact-response actor identity and the mode derived from a complete
 * 1v1/5v5 roster. Only a bound, nonempty descriptor list may block a candidate
 * in the counterfactual; missing, empty, malformed, stale or mismatched inputs
 * remain unknown. This projection never mutates Native legal actions.
 */
function projectStrategicMovesAcrossCurrentViewerModeHypothesisRankings(
  analysis, { legalActions, actorId, currentViewerModeProfileBinding } = {}
) {
  const baseline = analysis && analysis.baselineAnalysis;
  const ranking = baseline && baseline.ranking;
  const candidateRows = ranking && SAFE_ARRAY_IS_ARRAY(ranking.rankedCandidates)
    ? ranking.rankedCandidates : [];
  const modeField = ownDataField(currentViewerModeProfileBinding, 'mode');
  const boundActorField = ownDataField(currentViewerModeProfileBinding, 'actorId');
  const mode = modeField.present ? modeField.value : null;
  const inputValid = SAFE_ARRAY_IS_ARRAY(legalActions)
    && typeof actorId === 'string' && nonemptyString(actorId)
    && currentViewerModeProfileBinding && typeof currentViewerModeProfileBinding === 'object'
    && !SAFE_ARRAY_IS_ARRAY(currentViewerModeProfileBinding)
    && boundActorField.present && boundActorField.value === actorId;
  if (!inputValid || (mode !== 'solo' && mode !== 'team')) {
    return {
      schema: 'veyra.strategic_current_viewer_mode_hypothesis_rankings.r1.v1',
      status: mode === 'solo' || mode === 'team'
        ? 'withheld_invalid_actor_profile_binding' : 'withheld_current_mode_unclassified',
      source: 'same-response pvp_battle_state.php me.skills.allowed_modes',
      authority: 'observational_only_not_legality',
      interpretation: 'counterfactual_candidate_suppression_only',
      currentMode: mode === 'solo' || mode === 'team' ? mode : null,
      observationCoverage: {
        totalCandidateCount: candidateRows.length,
        boundCandidateCount: 0,
        knownCandidateCount: 0,
        unknownCandidateHandles: [],
        unboundCandidateHandles: []
      },
      modeHypotheses: [],
      probabilitiesAssigned: false,
      liveSubmissionAuthorized: false
    };
  }

  const eligibleIgnored = [];
  const eligibleAllowedMode = [];
  const blockedCandidateHandles = [];
  const unknownCandidateHandles = [];
  const unboundCandidateHandles = [];
  const unscoredCandidateHandles = [];
  let boundCandidateCount = 0;
  let knownCandidateCount = 0;
  for (let index = 0; index < candidateRows.length; index += 1) {
    const candidate = candidateRows[index];
    if (!candidate || candidate.status !== 'ranked'
        || !SAFE_NUMBER_IS_FINITE(candidate.worstCaseScore)) {
      if (candidate && nonemptyString(candidate.candidateHandle)) {
        safeArrayAppend(unscoredCandidateHandles, candidate.candidateHandle);
      }
      continue;
    }
    safeArrayAppend(eligibleIgnored, candidate);
    const observation = readModeObservationForCandidate(
      candidate, legalActions, actorId, currentViewerModeProfileBinding, mode
    );
    if (observation.status === 'unbound') {
      safeArrayAppend(unboundCandidateHandles, candidate.candidateHandle);
      continue;
    }
    if (observation.status !== 'known') {
      safeArrayAppend(unknownCandidateHandles, candidate.candidateHandle);
      continue;
    }
    boundCandidateCount += 1;
    knownCandidateCount += 1;
    if (observation.includesCurrentMode) {
      safeArrayAppend(eligibleAllowedMode, candidate);
    } else {
      safeArrayAppend(blockedCandidateHandles, candidate.candidateHandle);
    }
  }

  const ignoredRank = rankModeCandidates(eligibleIgnored);
  const allowedModeRank = rankModeCandidates(eligibleAllowedMode);
  const modeEvidenceIncomplete = unknownCandidateHandles.length > 0
    || unboundCandidateHandles.length > 0 || unscoredCandidateHandles.length > 0;
  const baselineCandidateCoverageIncomplete = unscoredCandidateHandles.length > 0;
  const allowedModeStatus = modeEvidenceIncomplete
    ? 'withheld_incomplete_allowed_modes_evidence'
    : eligibleAllowedMode.length === 0
      ? (blockedCandidateHandles.length > 0
        ? 'withheld_all_candidates_excluded_by_observed_mode'
        : 'withheld_no_robust_scored_candidates')
      : allowedModeRank.tiedBest
        ? 'withheld_mode_sensitivity_tie'
        : 'unique_best_under_observed_mode_interpretation';
  const unknownHandlesForProfile = [];
  const unboundHandlesForProfile = [];
  const unscoredHandlesForProfile = [];
  for (let index = 0; index < unknownCandidateHandles.length; index += 1) {
    safeArrayAppend(unknownHandlesForProfile, unknownCandidateHandles[index]);
  }
  for (let index = 0; index < unboundCandidateHandles.length; index += 1) {
    safeArrayAppend(unboundHandlesForProfile, unboundCandidateHandles[index]);
  }
  for (let index = 0; index < unscoredCandidateHandles.length; index += 1) {
    safeArrayAppend(unscoredHandlesForProfile, unscoredCandidateHandles[index]);
  }
  return {
    schema: 'veyra.strategic_current_viewer_mode_hypothesis_rankings.r1.v1',
    status: modeEvidenceIncomplete ? 'withheld_incomplete_allowed_modes_evidence' : 'complete',
    source: 'same-response pvp_battle_state.php me.skills.allowed_modes',
    authority: 'observational_only_not_legality',
    interpretation: 'counterfactual_candidate_suppression_only',
    currentMode: mode,
    observationCoverage: {
      totalCandidateCount: candidateRows.length,
      boundCandidateCount,
      knownCandidateCount,
      unknownCandidateHandles,
      unboundCandidateHandles,
      unscoredCandidateHandles
    },
    modeHypotheses: [
      {
        id: 'descriptor_ignored',
        assumption: 'Keep the Native candidate set unchanged; mode descriptors do not affect this interpretation.',
        status: baselineCandidateCoverageIncomplete
          ? 'withheld_incomplete_candidate_coverage'
          : ignoredRank.candidateRankings.length === 0
            ? 'withheld_no_robust_scored_candidates'
            : ignoredRank.tiedBest
              ? 'withheld_mode_sensitivity_tie'
              : 'unique_best_under_interpretation',
        candidateCount: ignoredRank.candidateRankings.length,
        candidateRankings: ignoredRank.candidateRankings,
        bestCandidateHandle: ignoredRank.bestCandidateHandle,
        bestWorstCaseScore: ignoredRank.bestWorstCaseScore
      },
      {
        id: 'known_allowed_modes_exclude_other_mode',
        assumption: 'In this unweighted counterfactual only, a nonempty same-response allowed_modes list that omits the adapter-bound current mode blocks its candidate.',
        status: allowedModeStatus,
        candidateCount: allowedModeRank.candidateRankings.length,
        candidateRankings: allowedModeRank.candidateRankings,
        blockedCandidateHandles,
        unknownCandidateHandles: unknownHandlesForProfile,
        unboundCandidateHandles: unboundHandlesForProfile,
        unscoredCandidateHandles: unscoredHandlesForProfile,
        bestCandidateHandle: !modeEvidenceIncomplete ? allowedModeRank.bestCandidateHandle : null,
        bestWorstCaseScore: !modeEvidenceIncomplete ? allowedModeRank.bestWorstCaseScore : null
      }
    ],
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false
  };
}

// Pure projection for callers that already hold the current-response
// readiness analysis. This keeps UI diagnostics from repeating the full
// mechanics-world scoring pass that produced the shared candidate set.
function projectStrategicMovesAcrossReadinessHypothesisRankings(analysis) {
  if (!analysis || typeof analysis !== 'object'
      || !analysis.baselineAnalysis || typeof analysis.baselineAnalysis !== 'object') {
    throw new TypeError('analysis must contain the maintained current-viewer readiness result');
  }
  const baseline = analysis.baselineAnalysis;
  const ranking = baseline && baseline.ranking;
  const candidateRows = ranking && SAFE_ARRAY_IS_ARRAY(ranking.rankedCandidates)
    ? ranking.rankedCandidates : [];
  const profiles = SAFE_ARRAY_IS_ARRAY(analysis.readinessHypotheses)
    ? analysis.readinessHypotheses : [];

  const seenCandidateHandles = new SAFE_SET();
  const seenCandidateIndexes = new SAFE_SET();
  for (let index = 0; index < candidateRows.length; index += 1) {
    const candidate = candidateRows[index];
    const handle = candidate && candidate.candidateHandle;
    const candidateIndex = candidate && candidate.inputOrder;
    if (!nonemptyString(handle) || setHas(seenCandidateHandles, handle)
        || !SAFE_NUMBER_IS_SAFE_INTEGER(candidateIndex) || candidateIndex < 0
        || candidateIndex >= candidateRows.length
        || setHas(seenCandidateIndexes, candidateIndex)) {
      fail('R422_READINESS_RANKING_CANDIDATE_IDENTITY_INVALID',
        'baseline mechanics ranking must retain unique candidate handles and source input ordinals');
    }
    setAdd(seenCandidateHandles, handle);
    setAdd(seenCandidateIndexes, candidateIndex);
  }

  const readinessRankings = [];
  for (let profileIndex = 0; profileIndex < profiles.length; profileIndex += 1) {
    const profile = profiles[profileIndex];
    if (!profile || typeof profile.id !== 'string'
        || !SAFE_NUMBER_IS_SAFE_INTEGER(profile.candidateCount)
        || profile.candidateCount < 0) {
      fail('R422_READINESS_RANKING_PROFILE_INVALID',
        'readiness hypothesis profile is missing its identity or eligible candidate count');
    }

    const excluded = new SAFE_SET();
    appendHandles(excluded, profile.blockedCandidateHandles, 'blockedCandidateHandles', seenCandidateHandles);
    appendHandles(excluded, profile.unknownCandidateHandles, 'unknownCandidateHandles', seenCandidateHandles);
    appendHandles(excluded, profile.unscoredCandidateHandles, 'unscoredCandidateHandles', seenCandidateHandles);
    // The readiness profile is defined over candidates present in every
    // mechanics world. Keep partial-world union members visible in the source
    // analysis, but exclude them from robust readiness score rankings.
    appendHandles(excluded,
      profile.mechanicsExcludedCandidateHandles === undefined
        ? [] : profile.mechanicsExcludedCandidateHandles,
      'mechanicsExcludedCandidateHandles', seenCandidateHandles);

    const eligibleRows = [];
    for (let candidateIndex = 0; candidateIndex < candidateRows.length; candidateIndex += 1) {
      const candidate = candidateRows[candidateIndex];
      const handle = candidate.candidateHandle;
      if (setHas(excluded, handle)) continue;
      if (candidate.status !== 'ranked'
          || !SAFE_NUMBER_IS_FINITE(candidate.worstCaseScore)) {
        fail('R422_READINESS_RANKING_CANDIDATE_SCORE_INVALID',
          'an eligible readiness candidate must retain a finite robust policy score');
      }
      safeArrayAppend(eligibleRows, candidate);
    }

    const sortedRows = sortByWorstCaseScore(eligibleRows);
    if (sortedRows.length !== profile.candidateCount) {
      fail('R422_READINESS_RANKING_COVERAGE_MISMATCH',
        'readiness profile candidate count does not match its exact eligible candidate handles');
    }

    const candidateRankings = [];
    let previousScore = null;
    let previousRank = 0;
    for (let index = 0; index < sortedRows.length; index += 1) {
      const candidate = sortedRows[index];
      const score = candidate.worstCaseScore;
      const rankValue = index === 0 || score !== previousScore ? index + 1 : previousRank;
      safeArrayAppend(candidateRankings, {
        candidateHandle: candidate.candidateHandle,
        candidateIndex: candidate.inputOrder,
        rank: rankValue,
        worstCaseScore: score
      });
      previousScore = score;
      previousRank = rankValue;
    }

    safeArrayAppend(readinessRankings, {
      ...profile,
      rankingMetric: RANKING_METRIC,
      candidateRankings
    });
  }

  return {
    schema: RESULT_SCHEMA,
    status: analysis.status,
    source: analysis.source,
    authority: analysis.authority,
    interpretation: analysis.interpretation,
    observationCoverage: analysis.observationCoverage,
    readinessRankings,
    recommendation: analysis.recommendation,
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false,
    qualification: 'complete_candidate_rankings_under_unweighted_readiness_interpretations_not_authoritative_legality_or_win_probability',
    baselineAnalysis: baseline
  };
}

module.exports = SAFE_OBJECT_FREEZE({
  RESULT_SCHEMA,
  RANKING_METRIC,
  scoreStrategicMovesAcrossReadinessHypothesisRankings,
  projectStrategicMovesAcrossReadinessHypothesisRankings,
  projectStrategicMovesAcrossCurrentViewerModeHypothesisRankings
});
