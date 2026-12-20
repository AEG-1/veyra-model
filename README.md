# VEYRA

A combat decision model. **Mechanics → model → product.**

The maintained Engine represents game rules. The model ranks actions by their consequences. The browser exposes useful decisions.

## Rules

- Work in the existing source and tests; don't build parallel registries or process systems.
- Keep observed, inferred and unknown facts distinct. Hypotheses may change per-world candidates, never probabilities by themselves.
- Live writes require independent proof of owner, own turn, server permission, request identity and safe transport. Never act for another player.
- Source and tests are the maintained truth. Change docs only when a real contract changes; no routine status or handoff updates.

## Start

- [PLAN.md](PLAN.md) — product and engineering rules.
- [docs/ENGINE_AND_SOURCE_CONTRACT.md](docs/ENGINE_AND_SOURCE_CONTRACT.md) — Engine boundary.
- [docs/ACTOR_RUNTIME_VALUE_AND_MODEL_FEATURE_CONTRACT.md](docs/ACTOR_RUNTIME_VALUE_AND_MODEL_FEATURE_CONTRACT.md) — actor data.
- [docs/SHADOW_USERSCRIPT_INSTALL.md](docs/SHADOW_USERSCRIPT_INSTALL.md) — read-only browser preview.

## Verify

```sh
npm ci
npm run build:headless
npm run test:smoke:fast
```

Run the affected test group for a change. Evaluate a model only when there is an actual model candidate or a material training change.
