# Browser userscript and embedded UI

The browser build is one installable userscript. It embeds all three maintained browser components:

1. The generated browser decision kernel (`dist/veyra-player-decision-kernel-r508.js`).
2. The same-origin browser host (`ui/src/browser-shadow-host.mjs`).
3. The status/control panel (`ui/src/panel.mjs`, `mountVeyraStatusPanel`), whose UI is isolated in its own Shadow DOM.

Build it with:

```sh
npm run build:userscript:shadow
```

The installable artifact is `dist/veyra-shadow-controller-r508.user.js`. Its adjacent manifest records the exact source provenance and declares the embedded decision kernel, browser host and panel. The CI artifact named `veyra-browser-userscript-embedded-ui-<commit>` contains both files.

The separate `dist/veyra-headless-runtime-r508.cjs` is a Node.js runtime used by development/training and tests; it is not the browser UI and is not what the userscript installs. UI source files are `.mjs`, so a nested `ui/package.json` is unnecessary.

## Read-only Shadow mode

The visible panel is part of the compiled userscript, not an optional separately loaded page. It provides explicit account/side pins, status, Start shadow and Stop controls. Installation alone does not read account context or make a request. Start shadow begins a same-origin battle-state GET; Stop invalidates the session, aborts in-flight reads where possible and ignores stale results.

Shadow mode previews decisions only. It never submits actions or starts/joins matches. The target-page adapter, authenticated own-turn checks, server permissions, request/acknowledgement semantics and reconciliation must be independently established before any live submission can be enabled. The owner makes one final ACCEPT / RETURN FOR MORE TRAINING decision against the fully evaluated model/package; no separate activation approval follows acceptance.

Do not interpret a successful browser build, Shadow session or synthetic transport test as model qualification or live-action authorization. Unknown or unsupported inputs remain not-ready and fail closed at the affected action boundary.
