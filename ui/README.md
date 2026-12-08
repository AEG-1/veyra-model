# VEYRA UI layer

The UI is a separate presentation component under `ui/src/`. It mounts against an injected client interface and must not derive legal actions from visible cards or buttons. The current source provides a small status/control panel; it is not a verified recreation of the game's original visual interface.

The panel creates its styles inside its own Shadow DOM from `ui/src/panel.mjs`, so its presentation does not depend on a separately loaded stylesheet.

Start and Tick remain disabled unless the injected client explicitly reports both production submission and activation authorization. Stop remains available when the client exposes it. The browser shadow host can derive the Engine-local roster IDs and one-to-one battle-key map from the normalized R244 state response when no custom page adapter is supplied. It preserves absent/null source states and does not infer a token maximum or missing combat-profile values. A target-page bootstrap is still required to pin the page account, match and side; this bridge alone is not a verified current-client adapter.

A final userscript remains blocked until the current Plan 07 acceptance and release requirements in `PLAN.md` are met and the owner explicitly authorizes release. This UI module alone does not authorize a release.

## Shadow-only development userscript

The repository can build a development userscript that mounts this panel and the maintained browser decision kernel without enabling gameplay submission:

```sh
npm run build:userscript:shadow
```

The generated file is `dist/veyra-shadow-controller-r508.user.js`. Import that file into a browser userscript manager for a development session. It matches only `https://demonicscans.org/pvp_battle.php`.

The panel does not read account context or make a request on installation. When **Start shadow** is explicitly clicked, it asks for the authenticated account ID and side. R245 compares those pins with the same-response account, turn, side and roster. The browser host permits only a fresh, same-origin battle-state GET; it does not send action requests or start/join matches. Stop prevents future polls and discards stale in-flight results before reconciliation or diagnostics; an already-issued same-origin GET may finish, but its result is ignored.

This is a shadow preview, not a verified current-client adapter or production release. A cursor gap, account/side mismatch, unknown input or unsupported action scope must remain not-ready/fail-closed. Production Start and Tick remain disabled; do not treat this development artifact as authorization to submit actions.
