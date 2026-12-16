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
  for (const [value, label] of [['', 'Choose your side'], ['ally', 'Ally'], ['enemy', 'Enemy']]) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = label;
    sideSelect.appendChild(option);
  }
  sideLabel.appendChild(sideSelect);
  accountInput.addEventListener('input', render);
  sideSelect.addEventListener('change', render);
  const readOnlyNote = doc.createElement('p');
  readOnlyNote.textContent = 'Shadow mode is read-only for gameplay actions. A tab visibility change or page navigation stops polling; select Start shadow again when you return. Unattended matchmaking stays disabled without a supported target-page adapter.';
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
      let firstRankedCandidate;
      try {
        if (Array.isArray(rankedCandidates)) firstRankedCandidate = ownDataValue(rankedCandidates, '0');
      } catch (_) {
        firstRankedCandidate = undefined;
      }
      const rankRange = ownDataValue(firstRankedCandidate, 'rankRange');
      const bestRank = boundedDisplayInteger(ownDataValue(rankRange, 'best'), 1, 512);
      const worstRank = boundedDisplayInteger(ownDataValue(rankRange, 'worst'), 1, 512);
      if (bestRank !== null && worstRank !== null && bestRank <= worstRank) {
        lines.push('Top modeled rank range: ' + String(bestRank) + '–' + String(worstRank) + '.');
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

  const MATCHMAKING_STATUSES = new Set([
    'adapter_unavailable', 'disabled', 'stopped_pending_reconciliation',
    'checking_queue', 'idle', 'joining_queue', 'queued', 'matched',
    'starting_match', 'in_match', 'reconciling',
    'ambiguous_reconciliation_required', 'rejected', 'adapter_error'
  ]);
  const MATCHMAKING_OUTCOMES = new Set([
    'not_sent', 'pending', 'ambiguous', 'accepted', 'rejected',
    'not_applied', 'reconciled'
  ]);
  const MATCHMAKING_ERRORS = new Set([
    'MATCHMAKING_SCHEDULER_UNAVAILABLE',
    'MATCHMAKING_ADAPTER_CALL_FAILED',
    'MATCHMAKING_ADAPTER_RESULT_INVALID',
    'MATCHMAKING_ADAPTER_TIMEOUT',
    'MATCHMAKING_REQUEST_TIMEOUT_UNAVAILABLE',
    'MATCHMAKING_REQUEST_ID_UNAVAILABLE',
    'MATCHMAKING_ABORT_CONTROLLER_UNAVAILABLE'
  ]);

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
  for (const [key, label, method] of actions) {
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
      lastResult: current.lastResult ?? null,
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
