# VEYRA shadow userscript: install, update and rollback

**This is a development-only, read-only preview. It is not the production VEYRA release.** It reads the current battle state and previews the maintained Engine's decision. It does not submit character actions, change party settings or start matchmaking. The production submission and activation locks remain disabled in the bundle.

## Obtain the artifact

The `VEYRA shadow userscript artifact` workflow builds the installable file and its provenance manifest from the exact commit. On a successful run, download the artifact named `veyra-shadow-userscript-<commit>` from the run's Artifacts section and extract it. It contains:

- `veyra-shadow-controller-r508.user.js`: the userscript.
- `veyra-shadow-controller-r508.user.js.manifest.json`: the byte count, SHA-256 and source/build identities for that exact file.

Use the `.user.js` only from a successful workflow artifact. Keep the manifest beside it so the artifact can be identified later. Do not use a copied snippet, an edited bundle or a different Engine kernel with this entrypoint.

## Install and start a read-only preview

1. Install the `.user.js` file through your browser's userscript manager using its local-file/import flow.
2. Open a supported battle page at `https://demonicscans.org/pvp_battle.php?match_id=...`.
3. In the VEYRA panel, enter your own game account ID and choose your own side (`ally` or `enemy`). These values are session pins, not proof of identity.
4. Select **Start shadow**. The maintained same-response `me`, `turn` and roster checks must still verify the account, side and current turn before the Engine can produce a preview.
5. Use **Stop** to stop polling. No network request is made before the explicit Start click.

The installed host permits only same-origin GET reads of the pinned battle-state route. The panel explicitly labels the mode read-only. Account pins are cleared after Start succeeds; they are not written to local/session storage or diagnostics.

## Update and rollback

For an update, download the `.user.js` and manifest from one successful workflow run and retain that pair together. Install the new `.user.js` through the userscript manager. Keep the previous artifact pair until the new preview has been checked.

To roll back, disable or remove the current VEYRA script in the userscript manager and reinstall the previous saved `.user.js` artifact. Verify that its manifest still matches the saved file before reinstalling it. To uninstall entirely, disable or remove the VEYRA script from the manager.

## Scope and safety

This artifact is intentionally marked `development_shadow_only_not_release`. It is not an action-capable product package, an authorization to submit actions, a live-game test, or evidence that the server accepts any action request. The current-client receipt is GET-only; action POST/CSRF/server acceptance and party-leader semantics remain unknown. Do not modify the userscript metadata to widen the matching page, use cross-origin request privileges, enable a non-GET transport, or treat a candidate preview as permission to act.

The artifact workflow has read-only repository permissions and retains the build output for 90 days. Production submission and activation remain gated by the complete [PLAN.md](../PLAN.md) acceptance criteria and explicit owner authorization.
