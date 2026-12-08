# VEYRA UI layer

The UI is a separate presentation component under `ui/src/`. It mounts against an injected client interface and must not derive legal actions from visible cards or buttons. The current source provides a small status/control panel; it is not a verified recreation of the game's original visual interface.

The panel creates its styles inside its own Shadow DOM from `ui/src/panel.mjs`, so its presentation does not depend on a separately loaded stylesheet.

Start and Tick remain disabled unless the injected client explicitly reports both production submission and activation authorization. Stop remains available when the client exposes it. The panel does not implement the game-page host adapter or action transport.

A final userscript remains blocked until browser integration, all applicable Plan 06 release conditions and explicit authorization pass. This UI module alone does not authorize a release.
