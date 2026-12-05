# VEYRA UI layer

The UI is a separate presentation component under `ui/src/`. It mounts against an injected client interface and must not derive legal actions from visible cards/buttons. The current source provides a small status/control panel and stylesheet; it is not a faithful recreation of the existing game UI because no authenticated screenshot/DOM/CSS reference is present.

The browser decision kernel is generated separately at `dist/veyra-player-decision-kernel-r508.js`. A future final userscript can combine this with a reviewed browser host adapter and the UI component in one output. The panel does not provide the host adapter or game API transport itself. Start/tick controls remain locked unless the injected client explicitly reports both production submission and activation authorized; stop remains available where the client supports it.

No final userscript is authorized by this UI module. Plan 06 gates and explicit release authorization remain controlling.
