'use strict';

/*
 * VEYRA shadow-only browser userscript bootstrap.
 *
 * The page is not treated as an authority for account identity or side. At the
 * explicit Start shadow action, the user pins their own account ID and side.
 * R245 then checks both against the same-response authenticated `me`,
 * `turn` and roster before Engine/provider evaluation. The browser host
 * owns the same-origin GET-only transport and requires the locked kernel.
 */
(function installVeyraShadowUserscript(root) {
  const INSTALL_KEY = '__VEYRA_SHADOW_CONTROLLER_R508__';
  const PAGE_ORIGIN = 'https://demonicscans.org';
  const BATTLE_PATH = '/pvp_battle.php';

  if (root[INSTALL_KEY]) return;

  const doc = root.document;
  const locationRef = root.location;
  const engineApi = root.VEYRA_DECISION_KERNEL_R508;
  const browserHostApi = root.__VEYRA_BROWSER_SHADOW_HOST_R508;
  const panelApi = root.__VEYRA_STATUS_PANEL_R508;

  if (!doc || !doc.body || typeof doc.createElement !== 'function'
      || !locationRef || typeof locationRef.href !== 'string'
      || !engineApi || !browserHostApi || !panelApi) {
    return;
  }

  function contextError(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
  }

  function pinnedPageMatchId() {
    let page;
    try {
      page = new root.URL(locationRef.href);
    } catch {
      throw contextError('VEYRA_BROWSER_PAGE_URL_INVALID', 'Unsupported battle page URL');
    }
    if (page.origin !== PAGE_ORIGIN || page.pathname !== BATTLE_PATH
        || page.username || page.password || page.hash) {
      throw contextError('VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED', 'VEYRA is available only on the supported battle page');
    }
    const values = page.searchParams.getAll('match_id');
    if (values.length !== 1 || !/^[1-9][0-9]*$/.test(values[0])
        || !Number.isSafeInteger(Number(values[0]))) {
      throw contextError('VEYRA_BROWSER_MATCH_ID_INVALID', 'The battle page must contain exactly one valid match_id');
    }
    return Number(values[0]);
  }

  function readExplicitStartContext() {
    const matchId = pinnedPageMatchId();
    if (typeof root.prompt !== 'function') {
      throw contextError('VEYRA_BROWSER_PAGE_USER_REQUIRED', 'Explicit account pinning is unavailable in this browser context');
    }

    const rawUserId = root.prompt(
      'Enter your authenticated game account ID. VEYRA will compare it with me.user_id from the same-origin state response; a mismatch stops evaluation.'
    );
    if (typeof rawUserId !== 'string') {
      throw contextError('VEYRA_BROWSER_PAGE_USER_REQUIRED', 'Account pinning was cancelled');
    }
    const enteredUserId = rawUserId.trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(enteredUserId)) {
      throw contextError('VEYRA_BROWSER_PAGE_USER_REQUIRED', 'Enter a valid account ID to pin this session');
    }
    // prompt() always returns a string, but the current game state exposes
    // user IDs as numbers in some versions. Preserve the page's strict
    // turn.user_id identity contract by restoring only canonical decimal
    // safe-integer IDs to numbers. Nonnumeric, noncanonical or unsafe IDs
    // remain strings and therefore fail closed on a mismatched live type.
    const numericUserId = /^(?:0|[1-9][0-9]*)$/.test(enteredUserId)
      ? Number(enteredUserId) : NaN;
    const pageUserId = Number.isSafeInteger(numericUserId) ? numericUserId : enteredUserId;

    const rawSide = root.prompt(
      'Enter your own battle side: ally or enemy. The fresh server turn and roster must agree.'
    );
    if (typeof rawSide !== 'string') {
      throw contextError('VEYRA_BROWSER_SIDE_INVALID', 'Side pinning was cancelled');
    }
    const myBattleSide = rawSide.trim().toLowerCase();
    if (myBattleSide !== 'ally' && myBattleSide !== 'enemy') {
      throw contextError('VEYRA_BROWSER_SIDE_INVALID', 'Side must be ally or enemy');
    }

    return Object.freeze({
      matchId,
      pageUserId,
      myBattleSide,
      initialSinceLogId: 0
    });
  }

  const mountRoot = doc.createElement('div');
  mountRoot.setAttribute('data-veyra-shadow-controller', 'r508');
  doc.body.appendChild(mountRoot);

  let host;
  let panel;
  let destroyed = false;
  try {
    host = browserHostApi.createVeyraBrowserShadowHost({
      engineApi,
      locationRef,
      getStartContext: readExplicitStartContext
    });
    const client = Object.freeze({
      getStatus: () => host.getStatus(),
      getCompactPolicyInfo: () => engineApi.policy?.modelInfo ?? null,
      startShadow: () => host.startShadow(),
      stop: () => host.stop(),
      tickNow: () => host.tickNow()
    });
    panel = panelApi.mountVeyraStatusPanel({
      root: mountRoot,
      client,
      documentRef: doc
    });
  } catch (_) {
    try { host?.stop(); } catch (_) { /* keep bootstrap failure isolated */ }
    mountRoot.remove();
    return;
  }

  const installed = Object.freeze({
    getStatus: () => host.getStatus(),
    refresh: () => panel.refresh(),
    destroy() {
      if (destroyed) return false;
      destroyed = true;
      try { host.stop(); } finally {
        panel.destroy();
        mountRoot.remove();
        try { delete root[INSTALL_KEY]; } catch (_) { /* leave an inert duplicate guard */ }
      }
      return true;
    }
  });
  Object.defineProperty(root, INSTALL_KEY, {
    value: installed,
    configurable: true,
    enumerable: false,
    writable: false
  });
})(globalThis);
