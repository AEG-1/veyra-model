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
  const buttons = {};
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
      const current = client.getStatus() || {};
      const productionAuthorized = current.productionSubmissionEnabled === true
        && current.activationAuthorized === true;
      const shadowAvailable = current.shadowAvailable === true
        && current.productionSubmissionEnabled === false
        && current.activationAuthorized === false;
      if (key === 'shadowStart' && !shadowAvailable) return;
      if (key !== 'stop' && key !== 'shadowStart' && !productionAuthorized) return;
      if (typeof client[method] === 'function') client[method]();
      render();
    });
    buttons[key] = button;
    controls.appendChild(button);
  }
  const style = doc.createElement('style');
  style.textContent = ':host{font:13px system-ui,sans-serif;color:#111}section{padding:10px;border:1px solid #888;border-radius:8px;background:#fff}pre{white-space:pre-wrap}button{margin:4px;padding:6px 10px}';
  shadow.append(style, title, status, controls);
  function render() {
    if (destroyed) return false;
    const current = client.getStatus() || {};
    const policy = typeof client.getCompactPolicyInfo === 'function' ? client.getCompactPolicyInfo() : null;
    const productionAuthorized = current.productionSubmissionEnabled === true
      && current.activationAuthorized === true;
    const shadowAvailable = current.shadowAvailable === true
      && current.productionSubmissionEnabled === false
      && current.activationAuthorized === false;
    buttons.start.disabled = !productionAuthorized;
    buttons.tick.disabled = !productionAuthorized;
    buttons.shadowStart.disabled = !shadowAvailable || current.shadowRunning === true;
    buttons.stop.disabled = typeof client.stop !== 'function';
    status.textContent = JSON.stringify({
      status: current.status || 'unknown',
      mode: current.mode || (shadowAvailable ? 'shadow_available' : 'production'),
      shadowRunning: current.shadowRunning === true,
      productionSubmissionEnabled: current.productionSubmissionEnabled === true,
      activationAuthorized: current.activationAuthorized === true,
      requestSent: current.requestSent === true,
      localStateReadAgeMs: Number.isFinite(current.localStateReadAgeMs) ? current.localStateReadAgeMs : null,
      stateReadAgeBasis: current.stateReadAgeBasis || 'not_observed',
      serverTimestampUsed: current.serverTimestampUsed === true,
      lastStateReadTurnNo: Number.isSafeInteger(current.lastStateReadTurnNo) ? current.lastStateReadTurnNo : null,
      lastReconciliation: current.lastReconciliation ?? null,
      lastResult: current.lastResult ?? null,
      lastError: current.lastError?.code ?? current.lastError ?? null,
      policy: policy?.id || null
    }, null, 2);
    return true;
  }
  root.appendChild(host);
  render();
  if (typeof setIntervalImpl === 'function') {
    refreshTimer = setIntervalImpl(render, refreshIntervalMs);
    refreshScheduled = true;
  }
  return Object.freeze({
    element: host,
    refresh: render,
    destroy() {
      if (destroyed) return false;
      destroyed = true;
      if (refreshScheduled) {
        clearIntervalImpl(refreshTimer);
        refreshScheduled = false;
        refreshTimer = null;
      }
      host.remove();
      return true;
    }
  });
}
