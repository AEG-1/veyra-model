# VEYRA UI layer

The UI is a separate presentation component under `ui/src/`. It mounts against an injected client interface and must not derive legal actions from visible cards or buttons. The current source provides a small status/control panel; it is not a verified recreation of the game's original visual interface.

The panel creates its styles inside its own Shadow DOM from `ui/src/panel.mjs`, so its presentation does not depend on a separately loaded stylesheet.

Start and Tick remain disabled unless the injected client explicitly reports both production submission and activation authorization. Stop remains available when the client exposes it. The browser shadow host can derive the Engine-local roster IDs and one-to-one battle-key map from the normalized R244 state response when no custom page adapter is supplied. It preserves absent/null source states and does not infer a token maximum or missing combat-profile values. A target-page bootstrap is still required to pin the page account, match and side; this bridge alone is not a verified current-client adapter.

A final userscript remains blocked until the current Plan 07 acceptance and release requirements in `PLAN.md` are met and the owner explicitly authorizes release. This UI module alone does not authorize a release.
