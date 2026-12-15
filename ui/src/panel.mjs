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
  pinControls.setAttribute('aria-label', 'Session identity pin');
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
  readOnlyNote.textContent = 'Read-only shadow mode: VEYRA reads battle state and previews decisions. It does not submit actions.';
  pinControls.append(accountLabel, sideLabel, readOnlyNote);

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

  const actions = [
    ['start', 'Start', 'start'],
    ['shadowStart', 'Start shadow', 'startShadow'],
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
      if (key === 'stop') {
        try {
          if (typeof client.stop === 'function') client.stop();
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
        && current.activationAuthorized === true;
      const shadowAvailable = current.shadowAvailable === true
        && current.productionSubmissionEnabled === false
        && current.activationAuthorized === false;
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
  style.textContent = ':host{font:13px system-ui,sans-serif;color:#111}section{padding:10px;border:1px solid #888;border-radius:8px;background:#fff}pre{white-space:pre-wrap}label{display:block;margin:6px 4px}input,select{display:block;box-sizing:border-box;max-width:100%;padding:6px;margin-top:3px}p{margin:6px 4px;color:#444}button{margin:4px;padding:6px 10px}';
  shadow.append(style, title, pinControls, status, controls);
  function renderStatusUnavailable() {
    buttons.start.disabled = true;
    buttons.tick.disabled = true;
    buttons.shadowStart.disabled = true;
    accountInput.disabled = true;
    sideSelect.disabled = true;
    buttons.stop.disabled = typeof client.stop !== 'function';
    status.textContent = JSON.stringify({
      status: 'panel_status_unavailable',
      diagnosticCode: 'VEYRA_PANEL_STATUS_UNAVAILABLE',
      productionSubmissionEnabled: false,
      activationAuthorized: false,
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
    const productionAuthorized = current.productionSubmissionEnabled === true
      && current.activationAuthorized === true;
    const shadowAvailable = current.shadowAvailable === true
      && current.productionSubmissionEnabled === false
      && current.activationAuthorized === false;
    buttons.start.disabled = !productionAuthorized;
    buttons.tick.disabled = !productionAuthorized;
    const validAccountPin = /^[A-Za-z0-9_-]{1,128}$/.test(String(accountInput.value || '').trim());
    const validSidePin = ['ally', 'enemy'].includes(String(sideSelect.value || '').trim().toLowerCase());
    const shadowRunning = current.shadowRunning === true;
    buttons.shadowStart.disabled = !shadowAvailable || shadowRunning || !validAccountPin || !validSidePin;
    accountInput.disabled = !shadowAvailable || shadowRunning;
    sideSelect.disabled = !shadowAvailable || shadowRunning;
    buttons.stop.disabled = typeof client.stop !== 'function';
    status.textContent = JSON.stringify({
      status: current.status || 'unknown',
      mode: current.mode || (shadowAvailable ? 'shadow_available' : 'production'),
      shadowRunning,
      productionSubmissionEnabled: current.productionSubmissionEnabled === true,
      activationAuthorized: current.activationAuthorized === true,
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
