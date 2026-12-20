# VEYRA

A combat decision Engine and model. **Mechanics → model → product.**

The maintained Engine defines game rules and legal consequences. The model ranks decisions against reproducible baselines, including opponent response and win-probability prediction. The browser product will expose and, when independently authorized, execute the owner's own legal actions. Read-only preview is a validation mode, not the end state.

- [Operating plan](PLAN.md)
- [Engine and source contract](docs/ENGINE_AND_SOURCE_CONTRACT.md)
- [Actor data and model feature contract](docs/ACTOR_RUNTIME_VALUE_AND_MODEL_FEATURE_CONTRACT.md)
- [Browser preview installation](docs/SHADOW_USERSCRIPT_INSTALL.md)

For local verification, use Node.js 22 with `npm run build:refresh`, followed by the relevant test group (or `npm run test:smoke:fast`).
