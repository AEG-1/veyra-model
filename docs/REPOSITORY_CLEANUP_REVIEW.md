# Manual disposition of repository-audit candidates

Reviewed against the tracked tree at `b42b1289bd54a6a8596e8927e87ac4e6c97d6057`, after PR #265 was merged. The review covered all 179 tracked text files, the 180-path Git tree, repository imports and path literals, package scripts, workflows, and the UI entrypoint/test. The four paths below matched the static audit's conservative candidate set.

## Retained

- `training/models/r455/README.md` — **keep as model provenance documentation**. It records the frozen model identity, 66-feature shape, serialized size, synthetic-only qualification boundary and the separately named training-receipt location. Its SHA-256 value matches `model.json`'s `modelSha256`. It is not executable runtime source.
- `ui/README.md` — **keep as UI contract documentation**. It records the injected-client boundary, restrictions on inferring legal actions, Start/Tick authorization requirements, Stop availability and the fact that this component is not a final userscript/host adapter.
- `ui/package.json` — **keep as package metadata**. It contains only `{"type":"module"}`, with no dependencies or scripts. It establishes the UI directory's module interpretation and is configuration rather than orphan implementation code.

## Removed

- `ui/src/panel.css` — **remove the unused stylesheet sidecar**. No tracked module, package script, workflow, test or host entrypoint loaded it. The maintained `ui/src/panel.mjs` already creates a `style` element inside the panel's Shadow DOM and injects the same rules. The stylesheet's `sans-serif` fallback is now preserved in that injected rule. The UI smoke test asserts that the style element is present and the unused sidecar is absent.

The R455 model README, UI package metadata and panel stylesheet entered in repository import/curation commit `7e57c30e9339b4099eb5196e2c9cf06db0979b61`. The UI README predates that import: its earlier package-boundary wording is in commit `13dba6e137e7aa952a362ff711ee79c10d1b11b1` and was carried forward in the curation commit. Per-file history shows no edits to these paths after the curation commit and before this review. This is a repository-scoped consumer review: static analysis cannot prove that an undocumented external process never reads a path. No conclusion is made about consumers outside the repository.

The audit now classifies nested `README.md` files as documentation and nested `package.json` files as package configuration. The retained documentation/configuration is no longer labelled as candidate orphan code.
