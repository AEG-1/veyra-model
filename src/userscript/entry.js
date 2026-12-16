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
  // The stable key survives build-version changes. The version-specific
  // alias preserves the public test/diagnostic handle used by the R508 build.
  const INSTALL_KEY = '__VEYRA_SHADOW_CONTROLLER__';
  const VERSIONED_INSTALL_KEY = '__VEYRA_SHADOW_CONTROLLER_R508__';
  const INSTALL_VERSION = '0.0.0-r508-shadow';
  const INSTALL_MARKER_KEYS = Object.freeze([INSTALL_KEY, VERSIONED_INSTALL_KEY]);
  const PAGE_ORIGIN = 'https://demonicscans.org';
  const BATTLE_PATH = '/pvp_battle.php';

  // Page scripts share this global object. Never read a pre-existing
  // install marker or an injected bundle API through ordinary property access:
  // a page-defined accessor could execute during userscript bootstrap.
  const ownDataGlobal = name => {
    const descriptor = Object.getOwnPropertyDescriptor(root, name);
    return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? descriptor.value : undefined;
  };
  // Resolve page APIs only through data descriptors. The page shares this
  // global and its prototypes, so never evaluate accessor-backed fetch,
  // scheduler, AbortController or clock properties during bootstrap.
  function readDataProperty(target, field) {
    const seen = new Set();
    let current = target;
    for (let depth = 0; current !== null; depth += 1) {
      if (depth >= 64 || seen.has(current)) return { status: 'invalid' };
      seen.add(current);
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(current, field);
      } catch (_) {
        return { status: 'invalid' };
      }
      if (descriptor) {
        if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
          return { status: 'invalid' };
        }
        return { status: 'valid', value: descriptor.value, owner: current };
      }
      try {
        current = Object.getPrototypeOf(current);
      } catch (_) {
        return { status: 'invalid' };
      }
    }
    return { status: 'missing' };
  }

  // Reflect.apply is itself page-global mutable state. Capture its data
  // descriptor before constructing wrappers so later page replacement cannot
  // alter receiver binding or teardown. A missing/accessor-backed method is a
  // bootstrap failure, not a deferred exception.
  const reflectSnapshot = readDataProperty(root, 'Reflect');
  const reflectApplySnapshot = reflectSnapshot.status === 'valid'
    ? readDataProperty(reflectSnapshot.value, 'apply') : { status: 'invalid' };
  const reflectApplyImpl = reflectApplySnapshot.status === 'valid'
    && typeof reflectApplySnapshot.value === 'function'
    ? reflectApplySnapshot.value : null;

  function captureGlobalFunction(name) {
    const snapshot = readDataProperty(root, name);
    if (snapshot.status !== 'valid' || typeof snapshot.value !== 'function') return null;
    const method = snapshot.value;
    return (...args) => reflectApplyImpl(method, root, args);
  }

  function captureObjectMethod(target, name) {
    const snapshot = readDataProperty(target, name);
    if (snapshot.status !== 'valid' || typeof snapshot.value !== 'function') return null;
    const method = snapshot.value;
    return (...args) => reflectApplyImpl(method, target, args);
  }

  function installVersionRank(value) {
    if (typeof value !== 'string') return null;
    const match = /^0\\.0\\.0-r([0-9]+)-shadow$/.exec(value);
    if (!match) return null;
    const rank = Number(match[1]);
    return Number.isSafeInteger(rank) ? rank : null;
  }

  const CURRENT_INSTALL_RANK = installVersionRank(INSTALL_VERSION);

  function removeInstallMarkers(installed) {
    for (const key of INSTALL_MARKER_KEYS) {
      try {
        const descriptor = Object.getOwnPropertyDescriptor(root, key);
        if (descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
            && descriptor.value === installed) {
          delete root[key];
        }
      } catch (_) { /* best-effort removal; an inaccessible marker keeps upgrades fail-closed */ }
    }
  }

  function registerInstallMarkers(installed) {
    const registered = [];
    try {
      // Never overwrite a marker that appeared after the startup preflight.
      for (const key of INSTALL_MARKER_KEYS) {
        if (Object.getOwnPropertyDescriptor(root, key)) return false;
      }
      for (const key of INSTALL_MARKER_KEYS) {
        Object.defineProperty(root, key, {
          value: installed,
          configurable: true,
          enumerable: false,
          writable: false
        });
        registered.push(key);
      }
      return true;
    } catch (_) {
      removeInstallMarkers(installed);
      return false;
    }
  }

  // Retire only a controller whose own-data destroy method is available.
  // Unknown/future versions and accessor-backed markers fail closed; never
  // invoke a page getter or replace a controller that we cannot stop safely.
  function prepareInstallSlot() {
    const existing = [];
    for (const key of INSTALL_MARKER_KEYS) {
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(root, key);
      } catch (_) {
        return false;
      }
      if (!descriptor) continue;
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) return false;
      const previous = descriptor.value;
      if (!previous || (typeof previous !== 'object' && typeof previous !== 'function')) return false;
      const row = existing.find(candidate => candidate.value === previous);
      if (row) row.keys.push(key);
      else existing.push({ value: previous, keys: [key] });
    }
    if (existing.length === 0) return true;

    for (const row of existing) {
      let versionDescriptor;
      try {
        versionDescriptor = Object.getOwnPropertyDescriptor(row.value, 'version');
      } catch (_) {
        return false;
      }
      if (versionDescriptor) {
        if (!Object.prototype.hasOwnProperty.call(versionDescriptor, 'value')) return false;
        const versionRank = installVersionRank(versionDescriptor.value);
        if (versionRank === null || versionRank >= CURRENT_INSTALL_RANK) return false;
      } else if (row.keys.some(key => key !== VERSIONED_INSTALL_KEY)) {
        // The stable marker is a versioned contract. An unknown stable marker
        // cannot be safely classified as an older VEYRA installation.
        return false;
      }

      let destroyDescriptor;
      try {
        destroyDescriptor = Object.getOwnPropertyDescriptor(row.value, 'destroy');
      } catch (_) {
        return false;
      }
      if (!destroyDescriptor
          || !Object.prototype.hasOwnProperty.call(destroyDescriptor, 'value')
          || typeof destroyDescriptor.value !== 'function'
          || typeof reflectApplyImpl !== 'function') {
        return false;
      }
      try {
        reflectApplyImpl(destroyDescriptor.value, row.value, []);
      } catch (_) {
        return false;
      }
      // The retiring controller must release every marker that named it.
      // A failed/partial teardown blocks the replacement rather than allowing
      // two pollers or panels to coexist in one page realm.
      for (const key of INSTALL_MARKER_KEYS) {
        let descriptor;
        try {
          descriptor = Object.getOwnPropertyDescriptor(root, key);
        } catch (_) {
          return false;
        }
        if (descriptor && (!Object.prototype.hasOwnProperty.call(descriptor, 'value')
            || descriptor.value === row.value)) return false;
      }
    }
    for (const key of INSTALL_MARKER_KEYS) {
      try {
        if (Object.getOwnPropertyDescriptor(root, key)) return false;
      } catch (_) {
        return false;
      }
    }
    return true;
  }

  if (!prepareInstallSlot()) return;

  const doc = root.document;
  if (!doc || !doc.body || typeof doc.createElement !== 'function') return;

  function showBootstrapFailure(code, partialMountRoot = null) {
    if (partialMountRoot) partialMountRoot.remove();
    const mountRoot = doc.createElement('div');
    mountRoot.setAttribute('data-veyra-bootstrap-status', code);

    const status = doc.createElement('section');
    status.setAttribute('role', 'alert');
    status.setAttribute('aria-label', 'VEYRA initialization status');
    const heading = doc.createElement('strong');
    heading.textContent = 'VEYRA could not initialize';
    const explanation = doc.createElement('p');
    explanation.textContent = 'Reload this supported battle page after verifying the installed VEYRA userscript artifact. No game action was taken.';
    const diagnosticCode = doc.createElement('code');
    diagnosticCode.textContent = code;
    status.appendChild(heading);
    status.appendChild(explanation);
    status.appendChild(diagnosticCode);
    mountRoot.appendChild(status);
    doc.body.appendChild(mountRoot);

    let destroyed = false;
    const installed = Object.freeze({
      version: INSTALL_VERSION,
      getStatus() {
        return Object.freeze({
          status: 'bootstrap_error',
          mode: 'unavailable',
          bootstrapErrorCode: code,
          shadowAvailable: false,
          shadowRunning: false,
          productionSubmissionEnabled: false,
          modelAccepted: false,
          requestSent: false
        });
      },
      refresh() { return false; },
      destroy() {
        if (destroyed) return false;
        destroyed = true;
        mountRoot.remove();
        try {
          removeInstallMarkers(installed);
        } catch (_) { /* leave an inert duplicate guard */ }
        return true;
      }
    });
    if (!registerInstallMarkers(installed)) {
      // The static alert remains useful when either singleton marker cannot
      // be installed; any partial marker has already been removed.
      return null;
    }
    return installed;
  }

  const locationRef = root.location;
  // Capture page-shared URL APIs as own data properties at bootstrap. A page
  // can replace globals between installation and an explicit Start click;
  // the session must keep using the constructors validated at installation.
  const URLCtor = ownDataGlobal('URL');
  const URLSearchParamsCtor = ownDataGlobal('URLSearchParams');
  const fetchImpl = captureGlobalFunction('fetch');
  const AbortControllerImpl = ownDataGlobal('AbortController');
  const setTimeoutImpl = captureGlobalFunction('setTimeout');
  const clearTimeoutImpl = captureGlobalFunction('clearTimeout');
  const setIntervalImpl = captureGlobalFunction('setInterval');
  const clearIntervalImpl = captureGlobalFunction('clearInterval');
  const performanceSnapshot = readDataProperty(root, 'performance');
  const performanceNowImpl = performanceSnapshot.status === 'valid'
    ? captureObjectMethod(performanceSnapshot.value, 'now') : null;
  const dateSnapshot = readDataProperty(root, 'Date');
  const dateNowImpl = dateSnapshot.status === 'valid'
    ? captureObjectMethod(dateSnapshot.value, 'now') : null;
  const nowImpl = performanceNowImpl || dateNowImpl;
  const engineApi = ownDataGlobal('VEYRA_DECISION_KERNEL_R508');
  const browserHostApi = ownDataGlobal('__VEYRA_BROWSER_SHADOW_HOST_R508');
  const panelApi = ownDataGlobal('__VEYRA_STATUS_PANEL_R508');
  const matchmakingApi = ownDataGlobal('__VEYRA_MATCHMAKING_CONTROLLER_R508');
  const cryptoSnapshot = readDataProperty(root, 'crypto');
  const cryptoObject = cryptoSnapshot.status === 'valid' ? cryptoSnapshot.value : null;
  const randomUuidSnapshot = cryptoObject ? readDataProperty(cryptoObject, 'randomUUID') : { status: 'missing' };
  const randomUuidMethod = randomUuidSnapshot.status === 'valid'
    && typeof randomUuidSnapshot.value === 'function' ? randomUuidSnapshot.value : null;
  const createMatchmakingRequestId = randomUuidMethod
    ? () => 'veyra-' + reflectApplyImpl(randomUuidMethod, cryptoObject, []) : null;
  const bootstrapFailureCode = !locationRef || typeof locationRef.href !== 'string'
    ? 'VEYRA_BOOTSTRAP_PAGE_CONTEXT_UNAVAILABLE'
    // Never defer URL resolution to a page-controlled getter after install.
    : typeof URLCtor !== 'function' || typeof URLSearchParamsCtor !== 'function'
      ? 'VEYRA_BOOTSTRAP_URL_APIS_UNAVAILABLE'
      : !reflectApplyImpl ? 'VEYRA_BOOTSTRAP_REFLECT_APPLY_UNAVAILABLE'
        : !fetchImpl ? 'VEYRA_BOOTSTRAP_FETCH_UNAVAILABLE'
          : typeof AbortControllerImpl !== 'function'
          ? 'VEYRA_BOOTSTRAP_ABORT_CONTROLLER_UNAVAILABLE'
          : !setTimeoutImpl || !clearTimeoutImpl || !setIntervalImpl || !clearIntervalImpl
            ? 'VEYRA_BOOTSTRAP_SCHEDULERS_UNAVAILABLE'
            : !nowImpl ? 'VEYRA_BOOTSTRAP_CLOCK_UNAVAILABLE'
              : !engineApi ? 'VEYRA_BOOTSTRAP_KERNEL_UNAVAILABLE'
                : !browserHostApi ? 'VEYRA_BOOTSTRAP_HOST_UNAVAILABLE'
                  : !panelApi ? 'VEYRA_BOOTSTRAP_PANEL_UNAVAILABLE'
                    : !matchmakingApi ? 'VEYRA_BOOTSTRAP_MATCHMAKING_CONTROLLER_UNAVAILABLE' : null;

  if (bootstrapFailureCode) {
    try { showBootstrapFailure(bootstrapFailureCode); } catch (_) { /* best-effort static startup diagnostic */ }
    return;
  }

  function contextError(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
  }

  // The accepted current-client receipt observes user_id on me, the current
  // turn and the nested team roster. Bind all three with strict same-type/value
  // identity before R244 can build an Engine input. R244's later page-pin check
  // must not be reached through a type-coerced me/turn mismatch. This remains a
  // consistency check, not server authorization.
  function assertCurrentTurnRosterIdentity(payload) {
    const invalid = () => {
      throw contextError(
        'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MAPPING_MISMATCH',
        'The current-turn roster identity does not match the state response.'
      );
    };
    const ownData = (record, key) => {
      if (!record || typeof record !== 'object' || Array.isArray(record)) invalid();
      const descriptor = Object.getOwnPropertyDescriptor(record, key);
      if (!descriptor) return undefined;
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) invalid();
      return descriptor.value;
    };

    const me = ownData(payload, 'me');
    const meUserId = ownData(me, 'user_id');
    const turn = ownData(payload, 'turn');
    const side = ownData(turn, 'side');
    const turnKey = ownData(turn, 'key');
    const turnUserId = ownData(turn, 'user_id');
    if (!['ally', 'enemy'].includes(side)
        || typeof turnKey !== 'string' || turnKey.trim() === ''
        || typeof turnUserId !== 'number'
        || !Number.isSafeInteger(turnUserId)) {
      invalid();
    }
    // The current-client receipt records all three identity values as JSON
    // numbers. Inherited or accessor-backed values are unavailable; no getter
    // is invoked before the fail-closed identity decision.
    if (typeof meUserId !== 'number' || !Number.isSafeInteger(meUserId)
        || meUserId !== turnUserId) {
      invalid();
    }
    const teams = ownData(payload, 'teams');
    const sideState = ownData(teams, side);
    const playersByNum = ownData(sideState, 'players_by_num');
    if (!playersByNum || typeof playersByNum !== 'object' || Array.isArray(playersByNum)) {
      invalid();
    }
    const matchingRows = [];
    for (const slot of Object.keys(playersByNum)) {
      const rowDescriptor = Object.getOwnPropertyDescriptor(playersByNum, slot);
      if (!rowDescriptor || !Object.prototype.hasOwnProperty.call(rowDescriptor, 'value')) invalid();
      const row = rowDescriptor.value;
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      if (ownData(row, 'key') === turnKey) matchingRows.push(row);
    }
    if (matchingRows.length !== 1) invalid();
    const rosterUserId = ownData(matchingRows[0], 'user_id');
    if (typeof rosterUserId !== 'number' || !Number.isSafeInteger(rosterUserId)
        || rosterUserId !== turnUserId) {
      invalid();
    }
    return true;
  }

  function pinnedPageMatchId() {
    let page;
    try {
      page = new URLCtor(locationRef.href);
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

  function readExplicitStartContext(pin) {
    const matchId = pinnedPageMatchId();
    if (!pin || typeof pin !== 'object' || Array.isArray(pin)) {
      throw contextError('VEYRA_BROWSER_PAGE_USER_REQUIRED',
        'Enter your account ID and side in the VEYRA panel before starting shadow mode');
    }
    const enteredUserId = typeof pin.pageUserId === 'string' || typeof pin.pageUserId === 'number'
      ? String(pin.pageUserId).trim() : '';
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(enteredUserId)) {
      throw contextError('VEYRA_BROWSER_PAGE_USER_REQUIRED', 'Enter a valid account ID to pin this session');
    }
    // State responses expose numeric user IDs in the approved current-client
    // shape. Restore only canonical safe decimal IDs to numbers; other IDs
    // stay strings and therefore retain the maintained strict identity check.
    const numericUserId = /^(?:0|[1-9][0-9]*)$/.test(enteredUserId)
      ? Number(enteredUserId) : NaN;
    const pageUserId = Number.isSafeInteger(numericUserId) ? numericUserId : enteredUserId;
    const myBattleSide = typeof pin.myBattleSide === 'string'
      ? pin.myBattleSide.trim().toLowerCase() : '';
    if (myBattleSide !== 'ally' && myBattleSide !== 'enemy') {
      throw contextError('VEYRA_BROWSER_SIDE_INVALID', 'Choose ally or enemy as your own battle side');
    }
    return Object.freeze({
      matchId,
      pageUserId,
      myBattleSide,
      initialSinceLogId: 0,
      engineInputProvider: ({ payload, pageUserId: pinnedPageUserId, myBattleSide: pinnedBattleSide }) => {
        assertCurrentTurnRosterIdentity(payload);
        return engineApi.buildGameClientNativeEngineInput({
          payload,
          pageUserId: pinnedPageUserId,
          myBattleSide: pinnedBattleSide
        });
      }
    });
  }

  const mountRoot = doc.createElement('div');
  mountRoot.setAttribute('data-veyra-shadow-controller', 'r508');
  doc.body.appendChild(mountRoot);

  let host;
  let panel;
  let destroyed = false;
  let pageHideListener = null;
  let pageHideRemoveEventListener = null;
  let visibilityChangeListener = null;
  let visibilityChangeRemoveEventListener = null;
  try {
    host = browserHostApi.createVeyraBrowserShadowHost({
      engineApi,
      locationRef,
      fetchImpl,
      AbortControllerImpl,
      reflectApplyImpl,
      URLCtor,
      URLSearchParamsCtor,
      setTimeoutImpl,
      clearTimeoutImpl,
      nowImpl,
      matchmakingApi,
      // No matchmaking page adapter is connected until its initiation and
      // reconciliation contract is supported by approved source evidence.
      matchmakingAdapter: null,
      createMatchmakingRequestId,
      getStartContext: readExplicitStartContext
    });
    const client = Object.freeze({
      getStatus: () => host.getStatus(),
      getCompactPolicyInfo: () => engineApi.policy?.modelInfo ?? null,
      startShadow: pin => host.startShadow(pin),
      startUnattendedMatchmaking: () => host.startUnattendedMatchmaking(),
      stopUnattendedMatchmaking: () => host.stopUnattendedMatchmaking(),
      stop: () => host.stop(),
      tickNow: () => host.tickNow()
    });
    panel = panelApi.mountVeyraStatusPanel({
      root: mountRoot,
      client,
      documentRef: doc,
      setIntervalImpl,
      clearIntervalImpl
    });
  } catch (_) {
    try { host?.stop(); } catch (_) { /* keep bootstrap failure isolated */ }
    try {
      showBootstrapFailure('VEYRA_BOOTSTRAP_INITIALIZATION_FAILED', mountRoot);
    } catch (_) {
      mountRoot.remove();
    }
    return;
  }

  // A document leaving the supported battle page must stop the shadow
  // poller immediately. This aborts its session-owned GET and prevents a
  // back-forward-cache restore from silently resuming an old run. The user
  // must explicitly Start again after returning to the page.
  // Resolve EventTarget methods from data descriptors, never through a
  // page-overridable [[Get]] on the shared Window object. A page-defined
  // accessor simply disables this optional lifecycle hook without running it.
  const readPageLifecycleMethod = name => {
    const snapshot = readDataProperty(root, name);
    return snapshot.status === 'valid' && typeof snapshot.value === 'function'
      ? snapshot.value : null;
  };
  try {
    const addPageLifecycleListener = readPageLifecycleMethod('addEventListener');
    pageHideRemoveEventListener = readPageLifecycleMethod('removeEventListener');
    if (addPageLifecycleListener && pageHideRemoveEventListener) {
      pageHideListener = () => {
        if (destroyed) return;
        try { host.stop(); } catch (_) { /* page teardown must not leak host errors */ }
      };
      reflectApplyImpl(addPageLifecycleListener, root, ['pagehide', pageHideListener, { once: true }]);
    }
  } catch (_) {
    pageHideListener = null;
    pageHideRemoveEventListener = null;
  }

  // A visibility transition means the page is no longer in the same
  // foreground interaction context. Stop rather than polling in the
  // background or trying to inspect a page-controlled visibility getter.
  // The user can explicitly start a fresh read-only session after returning.
  const readDocumentLifecycleMethod = name => {
    const snapshot = readDataProperty(doc, name);
    return snapshot.status === 'valid' && typeof snapshot.value === 'function'
      ? snapshot.value : null;
  };
  try {
    const addDocumentLifecycleListener = readDocumentLifecycleMethod('addEventListener');
    visibilityChangeRemoveEventListener = readDocumentLifecycleMethod('removeEventListener');
    if (addDocumentLifecycleListener && visibilityChangeRemoveEventListener) {
      visibilityChangeListener = () => {
        if (destroyed) return;
        try { host.stop(); } catch (_) { /* lifecycle cancellation must not leak host errors */ }
        try { panel.refresh(); } catch (_) { /* status refresh is best-effort */ }
      };
      reflectApplyImpl(addDocumentLifecycleListener, doc,
        ['visibilitychange', visibilityChangeListener]);
    }
  } catch (_) {
    if (visibilityChangeListener && visibilityChangeRemoveEventListener) {
      try {
        reflectApplyImpl(visibilityChangeRemoveEventListener, doc,
          ['visibilitychange', visibilityChangeListener]);
      } catch (_) {}
    }
    visibilityChangeListener = null;
    visibilityChangeRemoveEventListener = null;
  }

  function cleanupMountedResources() {
    // One failed teardown operation must not strand the remaining resources.
    // Host errors stay private; the panel/listener/mount are independently
    // released even if Stop or a page-controlled lifecycle hook fails.
    try { host.stop(); } catch (_) {}
    if (pageHideListener && pageHideRemoveEventListener) {
      try { reflectApplyImpl(pageHideRemoveEventListener, root, ['pagehide', pageHideListener]); } catch (_) {}
    }
    pageHideListener = null;
    pageHideRemoveEventListener = null;
    if (visibilityChangeListener && visibilityChangeRemoveEventListener) {
      try {
        reflectApplyImpl(visibilityChangeRemoveEventListener, doc,
          ['visibilitychange', visibilityChangeListener]);
      } catch (_) {}
    }
    visibilityChangeListener = null;
    visibilityChangeRemoveEventListener = null;
    try { panel.destroy(); } catch (_) {}
    try { mountRoot.remove(); } catch (_) {}
  }

  const installed = Object.freeze({
    version: INSTALL_VERSION,
    getStatus: () => host.getStatus(),
    refresh: () => panel.refresh(),
    startUnattendedMatchmaking() {
      return !destroyed && host.startUnattendedMatchmaking() === true;
    },
    stopUnattendedMatchmaking() {
      return host.stopUnattendedMatchmaking() === true;
    },
    destroy() {
      if (destroyed) return false;
      destroyed = true;
      cleanupMountedResources();
      removeInstallMarkers(installed);
      return true;
    }
  });
  if (!registerInstallMarkers(installed)) {
    destroyed = true;
    cleanupMountedResources();
    removeInstallMarkers(installed);
    try { showBootstrapFailure('VEYRA_BOOTSTRAP_INSTALL_REGISTRATION_FAILED'); } catch (_) {}
    return;
  }
})(globalThis);
