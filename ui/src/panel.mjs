function createPanelSetFromValues(...values) {
  const set = new Set();
  for (let index = 0; index < values.length; index += 1) set.add(values[index]);
  return set;
}

export function mountVeyraStatusPanel({
  root,
  client,
  documentRef = globalThis.document,
  setIntervalImpl = globalThis.setInterval,
  clearIntervalImpl = globalThis.clearInterval,
  refreshIntervalMs = 1000
} = {}) {
  if (!root || !client || typeof client.getStatus !== 'function') {
    throw new TypeError('root and a Veyra client are required');
  }
  if (!Number.isSafeInteger(refreshIntervalMs) || refreshIntervalMs < 250 || refreshIntervalMs > 30000) {
    throw new TypeError('refreshIntervalMs must be an integer from 250 to 30000');
  }
  if ((typeof setIntervalImpl === 'function') !== (typeof clearIntervalImpl === 'function')) {
    throw new TypeError('setIntervalImpl and clearIntervalImpl must be supplied together');
  }
  let destroyed = false;
  let refreshTimer = null;
  let refreshScheduled = false;
  const doc = documentRef;
  const host = doc.createElement('section');
  host.setAttribute('aria-label', 'VEYRA controller status');
  const shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  const title = doc.createElement('strong');
  title.textContent = 'VEYRA';
  const status = doc.createElement('pre');
  status.setAttribute('aria-live', 'polite');

  // Explicit session identity is entered in the isolated panel, not through
  // native browser prompts. Values are held only in this panel instance and
  // cleared as soon as Start succeeds; the fresh same-response Engine checks
  // remain authoritative and reject any mismatch.
  const pinControls = doc.createElement('div');
  pinControls.setAttribute('aria-label', 'Session setup and decision preview');
  const accountLabel = doc.createElement('label');
  accountLabel.textContent = 'Your game account ID';
  const accountInput = doc.createElement('input');
  accountInput.type = 'text';
  accountInput.maxLength = 128;
  accountInput.setAttribute('autocomplete', 'off');
  accountInput.setAttribute('autocapitalize', 'off');
  accountInput.setAttribute('spellcheck', 'false');
  accountInput.setAttribute('aria-label', 'Your game account ID');
  accountInput.setAttribute('data-veyra-account-pin', 'true');
  accountLabel.appendChild(accountInput);
  const sideLabel = doc.createElement('label');
  sideLabel.textContent = 'Your battle side';
  const sideSelect = doc.createElement('select');
  sideSelect.setAttribute('aria-label', 'Your battle side');
  sideSelect.setAttribute('data-veyra-side-pin', 'true');
  const sideOptions = [['', 'Choose your side'], ['ally', 'Ally'], ['enemy', 'Enemy']];
  for (let optionIndex = 0; optionIndex < sideOptions.length; optionIndex += 1) {
    const optionValues = sideOptions[optionIndex];
    const value = optionValues[0];
    const label = optionValues[1];
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = label;
    sideSelect.appendChild(option);
  }
  sideLabel.appendChild(sideSelect);
  accountInput.addEventListener('input', render);
  sideSelect.addEventListener('change', render);
  const readOnlyNote = doc.createElement('p');
  readOnlyNote.textContent = 'Shadow mode is read-only for gameplay actions. A tab visibility change stops Shadow polling only; page navigation or global Stop also cancels unattended matchmaking. Select Start shadow again when you return. Unattended matchmaking stays unavailable without a supported target-page adapter. Remove from this page tears down this page instance; remove the userscript in its manager to uninstall it permanently.';
  const decisionPreview = doc.createElement('section');
  decisionPreview.setAttribute('aria-label', 'Latest decision preview');
  const decisionPreviewTitle = doc.createElement('strong');
  decisionPreviewTitle.textContent = 'Latest decision preview';
  const decisionPreviewText = doc.createElement('pre');
  decisionPreviewText.setAttribute('aria-live', 'polite');
  const decisionPreviewNote = doc.createElement('p');
  decisionPreviewNote.textContent = 'The returned candidate count does not prove a complete action set. Model qualification and permission to submit actions are separate.';
  decisionPreview.append(decisionPreviewTitle, decisionPreviewText, decisionPreviewNote);
  pinControls.append(accountLabel, sideLabel, readOnlyNote, decisionPreview);

  // A candidate's rank is local to one mechanics world's ranking. The
  // current-viewer provider caps each world's actions at 10,000; the union
  // across worlds can be larger, but it does not expand an individual rank.
  const MAX_DISPLAY_CANDIDATE_RANK = 10000;

  function ownDataValue(record, key) {
    if (!record || typeof record !== 'object') return undefined;
    try {
      const descriptor = Object.getOwnPropertyDescriptor(record, key);
      return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
        ? descriptor.value : undefined;
    } catch (_) {
      return undefined;
    }
  }

  function boundedDisplayInteger(value, min = 0, max = 1000000) {
    return Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
  }

  function displayEnum(record, key, allowed) {
    const value = ownDataValue(record, key);
    return typeof value === 'string' && allowed.includes(value) ? value : null;
  }

  function displayBoolean(record, key) {
    const value = ownDataValue(record, key);
    return typeof value === 'boolean' ? value : null;
  }

  function displayArrayRows(value, maximum) {
    try {
      if (!Array.isArray(value)) return [];
      const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
      const length = lengthDescriptor
        && Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
        ? lengthDescriptor.value : -1;
      if (!Number.isSafeInteger(length) || length < 0) return [];
      const rows = [];
      for (let index = 0; index < Math.min(length, maximum); index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
          rows.push(descriptor.value);
        }
      }
      return rows;
    } catch (_) {
      return [];
    }
  }

  function projectDiagnosticCandidate(row) {
    if (!isDisplayRecord(row)) return null;
    const statusValue = displayEnum(row, 'status', [
      'ranked', 'conditionally_available_or_unscored', 'outcome_unresolved'
    ]);
    const availability = ownDataValue(row, 'availability');
    const presentWorldCount = boundedDisplayInteger(
      ownDataValue(availability, 'presentWorldCount'), 0, 512);
    const totalWorldCount = boundedDisplayInteger(
      ownDataValue(availability, 'totalWorldCount'), 0, 512);
    const result = {
      status: statusValue,
      availability: presentWorldCount !== null && totalWorldCount !== null
        && presentWorldCount <= totalWorldCount
        ? { presentWorldCount, totalWorldCount } : null
    };
    if (statusValue === 'outcome_unresolved') {
      result.rankRange = null;
      result.scoreRange = null;
      return result;
    }
    const rankRange = ownDataValue(row, 'rankRange');
    const best = boundedDisplayInteger(ownDataValue(rankRange, 'best'), 1, MAX_DISPLAY_CANDIDATE_RANK);
    const worst = boundedDisplayInteger(ownDataValue(rankRange, 'worst'), 1, MAX_DISPLAY_CANDIDATE_RANK);
    result.rankRange = best !== null && worst !== null && best <= worst
      ? { best, worst } : null;
    const scoreRange = ownDataValue(row, 'scoreRange');
    const minimum = ownDataValue(scoreRange, 'min');
    const maximum = ownDataValue(scoreRange, 'max');
    result.scoreRange = Number.isFinite(minimum) && Number.isFinite(maximum)
      && Math.abs(minimum) <= 1000000000 && Math.abs(maximum) <= 1000000000
      && minimum <= maximum
      ? { min: minimum, max: maximum } : null;
    return result;
  }

  function projectDiagnosticLastResult(value) {
    if (!isDisplayRecord(value)) return null;
    const result = {};
    const statusValue = displayEnum(value, 'status', [
      'shadow_only', 'selected', 'withheld', 'not_selected', 'unresolved', 'not_ready'
    ]);
    if (statusValue !== null) result.status = statusValue;
    const actorTurnStatus = displayEnum(value, 'actorTurnStatus', [
      'current_viewer_actor_verified', 'not_eligible', 'unverified', 'unresolved'
    ]);
    if (actorTurnStatus !== null) result.actorTurnStatus = actorTurnStatus;
    const eligibilityReasons = displayArrayRows(
      ownDataValue(value, 'eligibilityReasons'), 16
    ).filter(item => typeof item === 'string' && /^[a-z0-9_]{1,64}$/.test(item));
    if (eligibilityReasons.length > 0) result.eligibilityReasons = eligibilityReasons;
    const terminalOutcome = ownDataValue(value, 'terminalOutcome');
    const terminalOutcomeStatus = displayEnum(terminalOutcome, 'status', [
      'ended_outcome_unmapped'
    ]);
    if (terminalOutcomeStatus === 'ended_outcome_unmapped') {
      result.terminalOutcome = {
        status: terminalOutcomeStatus,
        outcomeKnown: false,
        winnerSide: null,
        draw: null
      };
    }
    const partyLeadershipStatus = displayEnum(value, 'partyLeadershipStatus', [
      'not_required', 'verified', 'not_verified', 'unresolved'
    ]);
    if (partyLeadershipStatus !== null) result.partyLeadershipStatus = partyLeadershipStatus;
    const boundedIntegerFields = [
      ['turnNo', 0, 1000000000],
      ['stateReadTurnNo', 0, 1000000000],
      ['localStateReadAgeMs', 0, 86400000],
      ['legalActionCount', 0, 100000]
    ];
    for (let fieldIndex = 0; fieldIndex < boundedIntegerFields.length; fieldIndex += 1) {
      const field = boundedIntegerFields[fieldIndex];
      const key = field[0];
      const min = field[1];
      const max = field[2];
      const number = boundedDisplayInteger(ownDataValue(value, key), min, max);
      if (number !== null) result[key] = number;
    }
    const enumFields = [
      ['candidateAvailability', ['available', 'unavailable', 'unresolved']],
      ['candidateSetStatus', [
        'complete_for_current_viewer_inventory', 'completeness_unverified',
        'incomplete', 'unresolved'
      ]]
    ];
    for (let enumIndex = 0; enumIndex < enumFields.length; enumIndex += 1) {
      const field = enumFields[enumIndex];
      const key = field[0];
      const allowed = field[1];
      const item = displayEnum(value, key, allowed);
      if (item !== null) result[key] = item;
    }

    const selectedAction = ownDataValue(value, 'selectedAction');
    if (isDisplayRecord(selectedAction)) {
      result.selectedAction = {
        status: displayEnum(selectedAction, 'status', [
          'selected', 'withheld_unresolved_outcome', 'not_selected'
        ]),
        actionType: displayEnum(selectedAction, 'actionType', ['skill', 'other', 'not_observed']),
        selectionBasis: displayEnum(selectedAction, 'selectionBasis', [
          'configured_policy',
          'live_hypothesis_robust_min_score',
          'live_hypothesis_conditional_modeled_world_min_score',
          'live_hypothesis_world_union_robust_min_score',
          'live_hypothesis_conditional_world_union_min_score',
          'not_observed'
        ]),
        targetCount: boundedDisplayInteger(ownDataValue(selectedAction, 'targetCount'), 0, 512)
      };
    }

    const requestOutcome = ownDataValue(value, 'requestOutcome');
    if (isDisplayRecord(requestOutcome)) {
      result.requestOutcome = {
        status: displayEnum(requestOutcome, 'status', [
          'disabled', 'not_sent', 'pending', 'accepted', 'rejected', 'ambiguous'
        ]),
        requestSent: displayBoolean(requestOutcome, 'requestSent')
      };
    }
    const reconciliation = ownDataValue(value, 'reconciliation');
    if (isDisplayRecord(reconciliation)) {
      const reconciliationStatus = displayEnum(reconciliation, 'status', [
        'no_pending_submission', 'reconciled', 'pending', 'ambiguous', 'not_required'
      ]);
      if (reconciliationStatus !== null) result.reconciliation = { status: reconciliationStatus };
    }

    const hypothesis = ownDataValue(value, 'hypothesisAnalysis');
    if (isDisplayRecord(hypothesis)) {
      const projectedHypothesis = {
        status: displayEnum(hypothesis, 'status', [
          'conditional_live_analysis', 'complete_live_analysis', 'unresolved', 'not_available'
        ]),
        worldCount: boundedDisplayInteger(ownDataValue(hypothesis, 'worldCount'), 0, 256),
        hypothesisSetComplete: displayBoolean(hypothesis, 'hypothesisSetComplete'),
        probabilitiesAssigned: displayBoolean(hypothesis, 'probabilitiesAssigned')
      };
      const recommendation = ownDataValue(hypothesis, 'recommendation');
      if (isDisplayRecord(recommendation)) {
        projectedHypothesis.recommendation = {
          status: displayEnum(recommendation, 'status', [
            'conditional_live_candidate_in_incomplete_hypothesis_set',
            'withheld_unresolved_action_outcomes',
            'no_recommendation',
            'selected'
          ]),
          liveSubmissionAuthorized: displayBoolean(recommendation, 'liveSubmissionAuthorized')
        };
      }
      const rankedCandidates = displayArrayRows(
        ownDataValue(hypothesis, 'rankedCandidates'), 5
      );
      projectedHypothesis.rankedCandidates = rankedCandidates
        .map(projectDiagnosticCandidate)
        .filter(Boolean);
      result.hypothesisAnalysis = projectedHypothesis;
    }

    const multiWorld = ownDataValue(value, 'multiWorldAnalysis');
    if (isDisplayRecord(multiWorld)) {
      const projectedMultiWorld = {
        schema: displayEnum(multiWorld, 'schema', ['r558_v2', 'r558_v3']),
        aggregation: displayEnum(multiWorld, 'aggregation', ['maximin_over_enumerated_cells']),
        probabilitiesAssigned: displayBoolean(multiWorld, 'probabilitiesAssigned'),
        worldInventoryComplete: displayBoolean(multiWorld, 'worldInventoryComplete'),
        stateWorldCount: boundedDisplayInteger(ownDataValue(multiWorld, 'stateWorldCount'), 0, 256),
        knownnessDigestWorldCount: boundedDisplayInteger(
          ownDataValue(multiWorld, 'knownnessDigestWorldCount'), 0, 256),
        opponentPolicyCount: boundedDisplayInteger(ownDataValue(multiWorld, 'opponentPolicyCount'), 0, 256),
        completedCellCount: boundedDisplayInteger(ownDataValue(multiWorld, 'completedCellCount'), 0, 65536),
        expectedCellCount: boundedDisplayInteger(ownDataValue(multiWorld, 'expectedCellCount'), 0, 65536),
        candidateOutcomeCount: boundedDisplayInteger(ownDataValue(multiWorld, 'candidateOutcomeCount'), 0, 131072),
        gridComplete: displayBoolean(multiWorld, 'gridComplete'),
        missingCellCount: boundedDisplayInteger(ownDataValue(multiWorld, 'missingCellCount'), 0, 65536),
        horizonPlies: boundedDisplayInteger(ownDataValue(multiWorld, 'horizonPlies'), 0, 160),
        recommendationStatus: displayEnum(multiWorld, 'recommendationStatus', [
          'conditional_robust_candidate', 'robust_tie', 'withheld_unresolved_outcomes',
          'withheld_incomplete_grid', 'not_available'
        ]),
        qualification: displayEnum(multiWorld, 'qualification', ['research_only_unqualified']),
        liveSubmissionAuthorized: displayBoolean(multiWorld, 'liveSubmissionAuthorized')
      };
      result.multiWorldAnalysis = projectedMultiWorld;
    }
    return result;
  }

  function isDisplayRecord(value) {
    if (!value || typeof value !== 'object') return false;
    try {
      return !Array.isArray(value);
    } catch (_) {
      return false;
    }
  }

  const SELECTION_BASIS_LABELS = Object.freeze({
    configured_policy: 'configured policy',
    live_hypothesis_robust_min_score: 'robust choice across modeled worlds',
    live_hypothesis_conditional_modeled_world_min_score: 'conditional choice across modeled worlds',
    live_hypothesis_world_union_robust_min_score: 'robust choice across candidate-union worlds',
    live_hypothesis_conditional_world_union_min_score: 'conditional choice across candidate-union worlds'
  });

  function renderDecisionPreview(snapshot) {
    const result = ownDataValue(snapshot, 'lastResult');
    if (!isDisplayRecord(result)) {
      decisionPreviewText.textContent = 'No decision preview yet. Start Shadow to inspect a current response.';
      return;
    }

    const lines = [];
    const actorTurnStatus = ownDataValue(result, 'actorTurnStatus');
    const turnNo = boundedDisplayInteger(ownDataValue(result, 'turnNo'));
    if (actorTurnStatus === 'current_viewer_actor_verified') {
      lines.push(turnNo === null
        ? 'Actor mapping: verified for this response.'
        : 'Actor mapping: verified for turn ' + String(turnNo) + '.');
    } else if (actorTurnStatus === 'not_eligible') {
      lines.push('Actor and turn: not eligible to act on this response.');
    } else {
      lines.push('Actor mapping and turn binding: not established.');
    }

    const terminalOutcome = ownDataValue(result, 'terminalOutcome');
    if (isDisplayRecord(terminalOutcome)
        && ownDataValue(terminalOutcome, 'status') === 'ended_outcome_unmapped') {
      lines.push('Match ended. Winner/draw attribution remains unknown; no action was evaluated.');
      const terminalRequestOutcome = ownDataValue(result, 'requestOutcome');
      if (ownDataValue(terminalRequestOutcome, 'requestSent') === false) {
        lines.push('Gameplay action request: not sent.');
      }
      decisionPreviewText.textContent = lines.join('\n');
      return;
    }

    const candidateCount = boundedDisplayInteger(ownDataValue(result, 'legalActionCount'));
    if (candidateCount !== null) {
      const coverageStatus = ownDataValue(result, 'candidateSetStatus');
      const coverage = coverageStatus === 'complete_for_current_viewer_inventory'
        ? 'same-response inventory coverage verified'
        : 'candidate-set completeness unverified';
      lines.push('Engine candidates: ' + String(candidateCount) + ' returned; ' + coverage + '.');
    } else {
      lines.push('Engine candidates: count not observed.');
    }

    const hypothesis = ownDataValue(result, 'hypothesisAnalysis');
    const hypothesisRecommendation = ownDataValue(hypothesis, 'recommendation');
    const hypothesisRecommendationStatus = ownDataValue(hypothesisRecommendation, 'status');
    const multiWorld = ownDataValue(result, 'multiWorldAnalysis');
    const plannerRecommendationStatus = ownDataValue(multiWorld, 'recommendationStatus');
    const selectedAction = ownDataValue(result, 'selectedAction');
    const selectedStatus = ownDataValue(selectedAction, 'status');
    if (selectedStatus === 'selected') {
      const actionType = ownDataValue(selectedAction, 'actionType');
      const actionLabel = actionType === 'skill' ? 'skill action'
        : actionType === 'other' ? 'other action' : 'action type not observed';
      const targetCount = boundedDisplayInteger(ownDataValue(selectedAction, 'targetCount'), 0, 512);
      const targetLabel = targetCount === null ? ''
        : targetCount === 1 ? ' to 1 target'
          : targetCount > 1 ? ' to ' + String(targetCount) + ' targets' : ' with no target';
      lines.push('Preview selection: ' + actionLabel + targetLabel + '.');
      const selectionBasis = ownDataValue(selectedAction, 'selectionBasis');
      const basisLabel = Object.prototype.hasOwnProperty.call(SELECTION_BASIS_LABELS, selectionBasis)
        ? SELECTION_BASIS_LABELS[selectionBasis] : null;
      lines.push('Selection basis: ' + (basisLabel || 'not established') + '.');
    } else if (selectedStatus === 'withheld_unresolved_outcome'
        || hypothesisRecommendationStatus === 'withheld_unresolved_action_outcomes') {
      lines.push('Engine abstained: action outcomes remain unresolved.');
    } else if (plannerRecommendationStatus === 'withheld_robust_tie') {
      lines.push('Engine abstained: robust multi-world comparison was tied.');
    } else {
      lines.push('Engine did not select an action for this response.');
    }
    if (hypothesis && typeof hypothesis === 'object') {
      const hypothesisWorldCount = boundedDisplayInteger(ownDataValue(hypothesis, 'worldCount'), 1, 256);
      if (hypothesisWorldCount !== null) {
        const hypothesisSetComplete = ownDataValue(hypothesis, 'hypothesisSetComplete');
        const setStatus = hypothesisSetComplete === true ? 'set marked complete'
          : hypothesisSetComplete === false ? 'set incomplete' : 'set completeness unknown';
        const probabilitiesAssigned = ownDataValue(hypothesis, 'probabilitiesAssigned');
        const probabilityStatus = probabilitiesAssigned === false ? 'no probabilities assigned'
          : probabilitiesAssigned === true ? 'probabilities assigned' : 'probability status unknown';
        lines.push('Mechanics hypotheses: ' + String(hypothesisWorldCount) + ' worlds; '
          + setStatus + '; ' + probabilityStatus + '.');
      }
      if (hypothesisRecommendationStatus === 'conditional_live_candidate_in_incomplete_hypothesis_set') {
        lines.push('Any hypothesis recommendation is conditional on an incomplete set of modeled mechanics.');
      } else if (hypothesisRecommendationStatus === 'withheld_unresolved_action_outcomes') {
        lines.push('No hypothesis recommendation: modeled action outcomes are unresolved.');
      }

      const rankedCandidates = ownDataValue(hypothesis, 'rankedCandidates');
      const candidateLines = [];
      try {
        if (Array.isArray(rankedCandidates)) {
          const lengthDescriptor = Object.getOwnPropertyDescriptor(rankedCandidates, 'length');
          const length = lengthDescriptor
            && Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
            ? lengthDescriptor.value : -1;
          // The ranked list is a union across worlds, not one world's
          // provider list. Its total length can exceed the per-world cap;
          // this preview reads only the first five own-data rows.
          if (Number.isSafeInteger(length) && length >= 0) {
            for (let index = 0; index < Math.min(length, 5); index += 1) {
              const rowDescriptor = Object.getOwnPropertyDescriptor(rankedCandidates, String(index));
              if (!rowDescriptor || !Object.prototype.hasOwnProperty.call(rowDescriptor, 'value')) continue;
              const row = rowDescriptor.value;
              if (!isDisplayRecord(row)) continue;
              const candidateHandle = ownDataValue(row, 'candidateHandle');
              if (typeof candidateHandle !== 'string' || !/^candidate:[0-9]+$/.test(candidateHandle)) continue;

              const isPreviewSelection = selectedStatus === 'selected'
                && ownDataValue(selectedAction, 'candidateHandle') === candidateHandle;
              const label = 'Candidate ' + String(index + 1)
                + (isPreviewSelection ? ' (preview selection)' : '');
              const availability = ownDataValue(row, 'availability');
              const presentWorldCount = boundedDisplayInteger(
                ownDataValue(availability, 'presentWorldCount'), 0, 512);
              const totalWorldCount = boundedDisplayInteger(
                ownDataValue(availability, 'totalWorldCount'), 0, 512);
              const availabilityIsValid = presentWorldCount !== null
                && totalWorldCount !== null && presentWorldCount <= totalWorldCount;
              const availabilityLabel = availabilityIsValid
                ? 'availability ' + String(presentWorldCount) + '/' + String(totalWorldCount)
                  + ' modeled worlds'
                  + (presentWorldCount < totalWorldCount
                    ? '; ranges cover present worlds only' : '')
                : 'availability unavailable';
              if (ownDataValue(row, 'status') === 'outcome_unresolved') {
                candidateLines.push(label + ': ' + availabilityLabel
                  + '; outcome unresolved; score and rank withheld.');
                continue;
              }

              const rankRange = ownDataValue(row, 'rankRange');
              const bestRank = boundedDisplayInteger(ownDataValue(rankRange, 'best'), 1, MAX_DISPLAY_CANDIDATE_RANK);
              const worstRank = boundedDisplayInteger(ownDataValue(rankRange, 'worst'), 1, MAX_DISPLAY_CANDIDATE_RANK);
              const rankLabel = bestRank !== null && worstRank !== null && bestRank <= worstRank
                ? 'rank ' + String(bestRank) + '–' + String(worstRank)
                : 'rank range unavailable';
              const scoreRange = ownDataValue(row, 'scoreRange');
              const minScore = ownDataValue(scoreRange, 'min');
              const maxScore = ownDataValue(scoreRange, 'max');
              const scoresValid = Number.isFinite(minScore) && Number.isFinite(maxScore)
                && Math.abs(minScore) <= 1000000000 && Math.abs(maxScore) <= 1000000000
                && minScore <= maxScore;
              const formatScore = value => {
                const rounded = Math.round(value * 1000) / 1000;
                return String(Object.is(rounded, -0) ? 0 : rounded);
              };
              const scoreLabel = scoresValid
                ? 'score ' + formatScore(minScore) + ' to ' + formatScore(maxScore)
                : 'score range unavailable';
              candidateLines.push(label + ': ' + rankLabel + '; ' + scoreLabel
                + '; ' + availabilityLabel + '.');
            }
          }
        }
      } catch (_) {
        // The panel is diagnostic-only: malformed or accessor-backed rows are omitted.
      }
      if (candidateLines.length > 0) {
        lines.push('Modeled candidate summaries (rank and score ranges across the analyzed set):');
        for (let candidateIndex = 0; candidateIndex < candidateLines.length; candidateIndex += 1) {
          lines[lines.length] = candidateLines[candidateIndex];
        }
      }
    }

    if (multiWorld && typeof multiWorld === 'object') {
      const stateWorldCount = boundedDisplayInteger(ownDataValue(multiWorld, 'stateWorldCount'), 1, 256);
      const opponentPolicyCount = boundedDisplayInteger(ownDataValue(multiWorld, 'opponentPolicyCount'), 1, 256);
      const completedCellCount = boundedDisplayInteger(ownDataValue(multiWorld, 'completedCellCount'), 0, 256);
      const expectedCellCount = boundedDisplayInteger(ownDataValue(multiWorld, 'expectedCellCount'), 1, 256);
      const missingCellCount = boundedDisplayInteger(ownDataValue(multiWorld, 'missingCellCount'), 0, 256);
      const gridComplete = ownDataValue(multiWorld, 'gridComplete') === true
        && completedCellCount !== null && expectedCellCount !== null
        && completedCellCount === expectedCellCount && missingCellCount === 0;
      if (stateWorldCount !== null && opponentPolicyCount !== null
          && completedCellCount !== null && expectedCellCount !== null) {
        let gridStatus = String(completedCellCount) + '/' + String(expectedCellCount) + ' cells completed';
        if (gridComplete) {
          gridStatus += ' (complete)';
        } else if (missingCellCount !== null && missingCellCount > 0) {
          gridStatus += '; ' + String(missingCellCount) + ' cell(s) missing';
        } else {
          gridStatus += '; grid completeness not established';
        }
        const candidateOutcomeCount = boundedDisplayInteger(ownDataValue(multiWorld, 'candidateOutcomeCount'), 0, 131072);
        const gridDetails = candidateOutcomeCount === null ? ''
          : '; ' + String(candidateOutcomeCount) + ' candidate outcomes';
        lines.push('Continuation grid: ' + String(stateWorldCount) + ' state worlds × '
          + String(opponentPolicyCount) + ' opponent policies; ' + gridStatus + gridDetails + '.');
      }
      const horizonPlies = boundedDisplayInteger(ownDataValue(multiWorld, 'horizonPlies'), 1, 160);
      if (horizonPlies !== null) lines.push('Continuation horizon: ' + String(horizonPlies) + ' plies.');
      if (ownDataValue(multiWorld, 'aggregation') === 'maximin_over_enumerated_cells') {
        lines.push('Cross-world comparison: maximin over enumerated cells.');
      }
      if (ownDataValue(multiWorld, 'probabilitiesAssigned') === false) {
        lines.push('Continuation scenarios are unweighted; no probabilities are assigned.');
      }
      if (ownDataValue(multiWorld, 'qualification') === 'research_only_unqualified') {
        lines.push('Planner status: research-only and unqualified.');
      }
    }

    const stateAge = boundedDisplayInteger(ownDataValue(snapshot, 'localStateReadAgeMs'), 0, 86400000);
    if (stateAge !== null) lines.push('Last decoded state response: ' + String(stateAge) + ' ms ago (local elapsed time).');

    const requestOutcome = ownDataValue(result, 'requestOutcome');
    const requestSent = ownDataValue(requestOutcome, 'requestSent');
    if (requestSent === false) {
      lines.push('Gameplay action request: not sent.');
    } else if (requestSent === true) {
      lines.push('Gameplay action request: sent; acknowledgement and reconciliation must be checked separately.');
    } else {
      lines.push('Gameplay action request: disposition not established.');
    }

    decisionPreviewText.textContent = lines.length
      ? lines.join('\n')
      : 'Decision details are not available for this response.';
  }

  const buttons = {};
  function readStatusSnapshot() {
    try {
      const current = client.getStatus();
      return current && typeof current === 'object' && !Array.isArray(current)
        ? current : null;
    } catch (_) {
      return null;
    }
  }

  const MATCHMAKING_STATUSES = createPanelSetFromValues(
    'adapter_unavailable', 'disabled', 'stopped_pending_reconciliation',
    'checking_queue', 'idle', 'joining_queue', 'queued', 'matched',
    'starting_match', 'in_match', 'reconciling',
    'ambiguous_reconciliation_required', 'rejected', 'adapter_error'
  );
  const MATCHMAKING_OUTCOMES = createPanelSetFromValues(
    'not_sent', 'pending', 'ambiguous', 'accepted', 'rejected',
    'not_applied', 'reconciled'
  );
  const MATCHMAKING_ERRORS = createPanelSetFromValues(
    'MATCHMAKING_SCHEDULER_UNAVAILABLE',
    'MATCHMAKING_ADAPTER_CALL_FAILED',
    'MATCHMAKING_ADAPTER_RESULT_INVALID',
    'MATCHMAKING_ADAPTER_TIMEOUT',
    'MATCHMAKING_REQUEST_TIMEOUT_UNAVAILABLE',
    'MATCHMAKING_REQUEST_ID_UNAVAILABLE',
    'MATCHMAKING_ABORT_CONTROLLER_UNAVAILABLE'
  );

  function summarizeMatchmaking(value) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    return Object.freeze({
      status: MATCHMAKING_STATUSES.has(source?.status) ? source.status : 'adapter_unavailable',
      adapterAvailable: source?.adapterAvailable === true,
      enabled: source?.enabled === true,
      queueState: typeof source?.queueState === 'string'
        && ['not_observed', 'idle', 'queued', 'matched', 'in_match', 'started',
          'ambiguous', 'not_applied', 'rejected', 'unavailable'].includes(source.queueState)
        ? source.queueState : 'not_observed',
      pendingOperation: ['join', 'start'].includes(source?.pendingOperation)
        ? source.pendingOperation : null,
      requestOutcome: MATCHMAKING_OUTCOMES.has(source?.requestOutcome)
        ? source.requestOutcome : 'not_sent',
      lastErrorCode: MATCHMAKING_ERRORS.has(source?.lastErrorCode)
        ? source.lastErrorCode : null
    });
  }

  const actions = [
    ['start', 'Start', 'start'],
    ['shadowStart', 'Start shadow', 'startShadow'],
    ['matchmakingStart', 'Enable unattended matchmaking', 'startUnattendedMatchmaking'],
    ['matchmakingStop', 'Disable unattended matchmaking', 'stopUnattendedMatchmaking'],
    ['stop', 'Stop', 'stop'],
    ['tick', 'Run one decision', 'tickNow']
  ];
  const controls = doc.createElement('div');
  for (let actionIndex = 0; actionIndex < actions.length; actionIndex += 1) {
    const action = actions[actionIndex];
    const key = action[0];
    const label = action[1];
    const method = action[2];
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => {
      if (destroyed) return;
      // Stop is the safety control: it must not depend on a successful
      // diagnostic read from the same host it is trying to stop.
      if (key === 'stop' || key === 'matchmakingStop') {
        // Stop remains available without a diagnostic read. This also lets a
        // user disable matchmaking while the state panel is temporarily unavailable.
        try {
          const stopMethod = key === 'stop' ? 'stop' : method;
          if (typeof client[stopMethod] === 'function') client[stopMethod]();
        } catch (_) {
          // The panel never forwards raw host exceptions into page-visible UI.
        }
        render();
        return;
      }
      const current = readStatusSnapshot();
      if (!current) {
        render();
        return;
      }
      const productionAuthorized = current.productionSubmissionEnabled === true
        && current.modelAccepted === true;
      const shadowAvailable = current.shadowAvailable === true
        && current.productionSubmissionEnabled === false;
      if (key === 'shadowStart') {
        const pageUserId = String(accountInput.value || '').trim();
        const myBattleSide = String(sideSelect.value || '').trim().toLowerCase();
        if (!shadowAvailable || !/^[A-Za-z0-9_-]{1,128}$/.test(pageUserId)
            || !['ally', 'enemy'].includes(myBattleSide)) return;
        const started = typeof client[method] === 'function'
          ? client[method]({ pageUserId, myBattleSide }) : false;
        if (started === true) {
          accountInput.value = '';
          sideSelect.value = '';
        }
      } else if (key === 'matchmakingStart') {
        const matchmaking = summarizeMatchmaking(current.matchmaking);
        if (!matchmaking.adapterAvailable || matchmaking.enabled
            || typeof client[method] !== 'function') return;
        client[method]();
      } else {
        if (!productionAuthorized) return;
        if (typeof client[method] === 'function') client[method]();
      }
      render();
    });
    buttons[key] = button;
    controls.appendChild(button);
  }
  const removeFromPageButton = doc.createElement('button');
  removeFromPageButton.type = 'button';
  removeFromPageButton.textContent = 'Remove from this page';
  removeFromPageButton.setAttribute('aria-label',
    'Stop and remove VEYRA from this page without uninstalling the userscript manager entry');
  removeFromPageButton.addEventListener('click', () => {
    if (destroyed || typeof client.removeFromPage !== 'function') return;
    try { client.removeFromPage(); } catch (_) {
      // Keep teardown failures private; the userscript manager remains the
      // authoritative way to disable or permanently uninstall the artifact.
    }
  });
  buttons.removeFromPage = removeFromPageButton;
  controls.appendChild(removeFromPageButton);
  const style = doc.createElement('style');
  style.textContent = ':host{font:13px system-ui,sans-serif;color:#111}section{padding:10px;border:1px solid #888;border-radius:8px;background:#fff}pre{white-space:pre-wrap}section[aria-label="Latest decision preview"]{margin-top:8px;background:#f7f8fa}section[aria-label="Latest decision preview"] pre{margin:6px 4px}label{display:block;margin:6px 4px}input,select{display:block;box-sizing:border-box;max-width:100%;padding:6px;margin-top:3px}p{margin:6px 4px;color:#444}button{margin:4px;padding:6px 10px}';
  shadow.append(style, title, pinControls, status, controls);
  function renderStatusUnavailable() {
    decisionPreviewText.textContent = 'Decision preview unavailable because current status could not be read.';
    buttons.start.disabled = true;
    buttons.tick.disabled = true;
    buttons.shadowStart.disabled = true;
    buttons.matchmakingStart.disabled = true;
    buttons.matchmakingStop.disabled = typeof client.stopUnattendedMatchmaking !== 'function';
    accountInput.disabled = true;
    sideSelect.disabled = true;
    buttons.stop.disabled = typeof client.stop !== 'function';
    buttons.removeFromPage.disabled = typeof client.removeFromPage !== 'function';
    status.textContent = JSON.stringify({
      status: 'panel_status_unavailable',
      diagnosticCode: 'VEYRA_PANEL_STATUS_UNAVAILABLE',
      productionSubmissionEnabled: false,
      modelAccepted: false,
      killSwitchEngaged: null,
      requestSent: false,
      stopAvailable: typeof client.stop === 'function'
    }, null, 2);
    return true;
  }

  function render() {
    if (destroyed) return false;
    const current = readStatusSnapshot();
    if (!current) return renderStatusUnavailable();
    let policy = null;
    try {
      policy = typeof client.getCompactPolicyInfo === 'function'
        ? client.getCompactPolicyInfo() : null;
    } catch (_) {
      // Policy metadata is informational and must not break the status panel.
    }
    renderDecisionPreview(current);
    const productionAuthorized = current.productionSubmissionEnabled === true
      && current.modelAccepted === true;
    const shadowAvailable = current.shadowAvailable === true
      && current.productionSubmissionEnabled === false;
    buttons.start.disabled = !productionAuthorized;
    buttons.tick.disabled = !productionAuthorized;
    const validAccountPin = /^[A-Za-z0-9_-]{1,128}$/.test(String(accountInput.value || '').trim());
    const validSidePin = ['ally', 'enemy'].includes(String(sideSelect.value || '').trim().toLowerCase());
    const shadowRunning = current.shadowRunning === true;
    buttons.shadowStart.disabled = !shadowAvailable || shadowRunning || !validAccountPin || !validSidePin;
    accountInput.disabled = !shadowAvailable || shadowRunning;
    sideSelect.disabled = !shadowAvailable || shadowRunning;
    const matchmaking = summarizeMatchmaking(current.matchmaking);
    buttons.matchmakingStart.disabled = !matchmaking.adapterAvailable || matchmaking.enabled
      || typeof client.startUnattendedMatchmaking !== 'function';
    buttons.matchmakingStop.disabled = !matchmaking.enabled
      || typeof client.stopUnattendedMatchmaking !== 'function';
    buttons.stop.disabled = typeof client.stop !== 'function';
    buttons.removeFromPage.disabled = typeof client.removeFromPage !== 'function';
    status.textContent = JSON.stringify({
      status: current.status || 'unknown',
      mode: current.mode || (shadowAvailable ? 'shadow_available' : 'production'),
      shadowRunning,
      productionSubmissionEnabled: current.productionSubmissionEnabled === true,
      modelAccepted: current.modelAccepted === true,
      killSwitchEngaged: typeof current.killSwitchEngaged === 'boolean' ? current.killSwitchEngaged : null,
      requestSent: current.requestSent === true,
      localStateReadAgeMs: Number.isFinite(current.localStateReadAgeMs) ? current.localStateReadAgeMs : null,
      stateReadAgeBasis: current.stateReadAgeBasis || 'not_observed',
      stateReadReconnectAttempts: Number.isSafeInteger(current.stateReadReconnectAttempts)
        ? current.stateReadReconnectAttempts : null,
      stateReadNextRetryDelayMs: Number.isSafeInteger(current.stateReadNextRetryDelayMs)
        ? current.stateReadNextRetryDelayMs : null,
      serverTimestampUsed: current.serverTimestampUsed === true,
      lastStateReadTurnNo: Number.isSafeInteger(current.lastStateReadTurnNo) ? current.lastStateReadTurnNo : null,
      lastReconciliation: current.lastReconciliation ?? null,
      turnCycleObservation: current.turnCycleObservation ?? null,
      turnCycleObservationError: current.turnCycleObservationError ?? null,
      matchmaking,
      lastResult: projectDiagnosticLastResult(current.lastResult),
      lastError: current.lastError?.code ?? current.lastError ?? null,
      policy: policy?.id || null
    }, null, 2);
    return true;
  }
  function releaseRefreshTimer() {
    if (!refreshScheduled) return;
    const timer = refreshTimer;
    refreshScheduled = false;
    refreshTimer = null;
    // Teardown remains best-effort: a scheduler failure must not prevent the
    // panel node from being detached or leave the instance refreshable.
    try { clearIntervalImpl(timer); } catch (_) {}
  }

  function rollbackFailedMount() {
    destroyed = true;
    releaseRefreshTimer();
    try { host.remove(); } catch (_) {}
  }

  try {
    root.appendChild(host);
    render();
    if (typeof setIntervalImpl === 'function') {
      refreshTimer = setIntervalImpl(render, refreshIntervalMs);
      refreshScheduled = true;
    }
  } catch (error) {
    // Do not strand a partially initialized panel when the first diagnostic
    // render or refresh scheduler fails before a destroy handle can be returned.
    rollbackFailedMount();
    throw error;
  }

  return Object.freeze({
    element: host,
    refresh: render,
    destroy() {
      if (destroyed) return false;
      destroyed = true;
      releaseRefreshTimer();
      try { host.remove(); } catch (_) {}
      return true;
    }
  });
}
