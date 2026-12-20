# Browser product and embedded UI

The browser bundle combines the generated decision kernel, the same-origin browser host and the embedded control panel. The UI is the product surface for displaying current state, legal choices, recommendations, assumptions and action status.

The currently installable development userscript is a read-only preview. That is a staging capability, not the final product goal. Mechanics and model quality come first; the eventual product must also support the owner's properly authorized own-turn action path. Submission stays disabled until actor identity, fresh-turn state, legal action, server permission, request identity, safe transport and response reconciliation are independently verified.

Build the current preview with:

```sh
npm run build:userscript:shadow
```

The installable artifact is `dist/veyra-shadow-controller-r508.user.js`; its manifest records the source provenance and embedded components. The separate headless runtime is for development, training and tests, not the browser installation.

Do not interpret a successful browser build, preview session or synthetic transport test as model qualification or live-action authorization. Unsupported or unknown inputs must remain visibly not-ready at the affected action boundary.
