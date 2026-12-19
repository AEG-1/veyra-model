'use strict';

const ReadinessConsumer = __require('src/strategy/strategic_hypothesis_policy_consumer.js');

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
  return projectStrategicMovesAcrossReadinessHypothesisRankings(
    ReadinessConsumer.scoreStrategicMovesAcrossReadinessHypotheses(options));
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
  projectStrategicMovesAcrossReadinessHypothesisRankings
});
