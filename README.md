# VEYRA

VEYRA is a mechanics-driven decision model delivered through a browser product.

## Build order

**Mechanics → model → product.**

1. **Mechanics:** understand game state and rules; implement supported rules and labelled hypotheses in the maintained Engine.
2. **Model:** evaluate candidate actions and consequences, learn from outcomes and measure decision quality against reproducible baselines.
3. **Product:** expose useful decisions through the browser runtime with strict owner, turn, permission and transport safeguards.

The model is the central capability. Documentation, tickets, workflows and validation exist to accelerate that work—not to become parallel workstreams.

## Start here

- [Product direction and current priorities](PLAN.md)
- [Contributor guide](AGENTS.md)
- [Technical reference index](docs/README.md)
- [Engine and source contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Model input contract](docs/ACTOR_RUNTIME_VALUE_AND_MODEL_FEATURE_CONTRACT.md)

## Development

Use the maintained modular source and the package scripts in `package.json`. Typical local checks are:

```sh
npm ci
npm run build:headless
npm run test:smoke:fast
```

Run the affected mechanics, model or browser test group for the change. Full model evaluation is reserved for an actual candidate or a material training-pipeline change.
