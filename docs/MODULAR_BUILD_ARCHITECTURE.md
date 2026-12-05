# Modular Engine and player-build architecture

R508's original 12,785,202-byte CommonJS bundle contains a 6.43 MB R455 training receipt and a 2.90 MB R457 WPR receipt. The compact R455 model is only 7.1 KB as a JSON artifact, with 66 features. The receipts are separate audit inputs, not per-decision dependencies.

## Layout

- `src/core`: combat rules, state, effects, resources and scheduler
- `src/actions`: native action catalog, inventory/target/action-envelope providers
- `src/strategy`: feature construction, Strategic Move and isolated model inference
- `runtime/adapters`, `runtime/safety`: game-client adapters and hard safety controls
- `training/`: training, evaluation, WPR and opponent logic; full receipts live separately
- `qualification/receipts/`: WPR and other qualification evidence
- `research/`, `data/`: capture/counterfactual diagnostics and rule data
- `ui/`: separate status panel and CSS
- `scripts/`, `tests/`, `build/`: build, regression and integrity tools

## Local verified outputs

| Target | Size | Format | Purpose |
|---|---:|---|---|
| `veyra-engine-kernel-r508.cjs` | 345,887 bytes | Node CommonJS | Mechanics only |
| `veyra-player-decision-kernel-r508.js` | 907,353 bytes | Browser IIFE, no Node built-ins | Selected action/target providers plus compact R455 selector/model |
| `veyra-headless-runtime-r508.cjs` | 1,601,839 bytes | Node CommonJS | Full research/headless integration, includes offline self-play tooling |

The browser decision bundle is 92.9% smaller than the monolith and excludes the full Gate A training receipt, WPR receipt and training pipeline. Its gzip transfer copy is 197,589 bytes. This is a decision library, not a complete userscript.

## Separate concerns

- Training code and receipts are separate from player runtime.
- The model's pure inference/validation function is in `src/strategy/model_inference.js`, not the training pipeline.
- The UI is a separate component and must not define legal actions.
- Build outputs in `dist/` are generated, never edited by hand.
- Browser release requires the verified page/host adapter and full request transport, plus all Plan 06 gates.

## Verification and status

The modular source is merged on `main`; post-merge GitHub Actions passed 74/74 source hashes, all three deterministic builds, generated output hashes, headless/browser/inference/UI smoke and the inventory-provenance guard. The original monolith's 107/107 fast and 76/76 slow results remain local-only and are not claimed as GitHub replay. The production build remains blocked by the Plan 06 qualification/release sequence and missing reviewed browser host adapter. **That does not block Phase 1 offline synthetic work.**

R455 remains a frozen synthetic research policy; its source-domain authentication and production eligibility flags are false. R457's WPR receipt is synthetic-only and says no real-match/production qualification. Current complete canonical action domains: 0/960; Tier 0 roots admitted: 0.
