# Current work status

**Updated:** 2026-12-05  
**Authority:** [root Plan 06](../PLAN.md), locked SHA-256 `611a8792b83405660409a12c8535b9a446a4b4f4af9054ba7c81d8038f8c9b96`.

## Active Engine candidate

R508 is the latest locally verified cumulative Engine. R507 is its immediate parent; R501–R507 are lineage, not parallel active Engines.

- Expected import path: `Veyra_Headless_Automator_R508.cjs`
- Full Engine bytes: 12,785,202
- Full Engine SHA-256: `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`
- Immediate parent R507 SHA-256: `8b748c8998ed5bd88cb38b701c7e365855d1e991fdfd32dc158c6844b5f8f759`
- R507 → R508 patch SHA-256: `60ac79b14fd9be02cf9abbb62c4e047c62c4f21877bcb941d9e4118f6f5d2991`
- Locked Plan 06 SHA-256: `611a8792b83405660409a12c8535b9a446a4b4f4af9054ba7c81d8038f8c9b96`
- Local fast/slow suites: 107/107 and 76/76.

**GitHub state:** neither the 12.8 MB monolith nor the modular source tree has yet been imported into this repository. The packages below are verified local handoffs. Do not call this a runnable GitHub Engine checkout until source files are actually imported, exact identities are verified remotely, and CI reruns the tests.

## Modular build: the 12.8 MB problem

The monolith embeds a 6.43 MB Gate A R455 training receipt and a 2.90 MB R457 WPR qualification receipt. Those are not per-decision requirements. The compact R455 model is 7,102 bytes as a JSON file (5,753 bytes compact), with 66 features.

The modular workspace contains 74 integrity-pinned source/data modules (2,013,797 bytes in aggregate), separated into:
- `src/core`, `src/actions`, `src/strategy` — mechanics, action derivation and selector/model inference
- `runtime/adapters`, `runtime/safety` — game-client adapters and safety boundaries
- `training/`, `qualification/receipts/` — separate training/evaluation and audit evidence
- `research/`, `data/` — capture/counterfactual diagnostics and rule data
- `ui/` — a separate status panel and stylesheet
- `scripts/`, `tests/`, `build/` — build/test tools, module registry and checksums

The pure R455 inference/validation path is factored out of the training pipeline. A browser-safe synchronous SHA-256 module replaces the two Node-only digest imports used by the decision dependency graph.

### Verified generated targets

| Artifact | Size | Notes |
|---|---:|---|
| Mechanics kernel | 345,887 bytes | 12 modules; Node CommonJS; mechanics only |
| Browser decision kernel | 907,353 bytes | 41 modules; browser IIFE; no Node built-ins or training/WPR receipts |
| Full headless runtime | 1,599,572 bytes | 61 modules; Node CommonJS; includes offline self-play tooling; not player distribution |
| Browser decision kernel gzip transfer | 197,589 bytes | Compressed transport copy; uncompressed browser bundle remains 907,353 bytes |

The browser decision kernel is about 92.9% smaller than the monolith. It is a browser-portable decision library, **not** a finished userscript. Page/host binding, a fully verified browser request transport and complete visual UI integration are not yet present.

## Verification

- Original R508 syntax: passed.
- Original R508 fast suite: 107/107; slow suite: 76/76.
- Extracted module identity inventory: 74/74.
- Mechanics, browser-decision and headless builds: syntax passed.
- Headless smoke: passed.
- Browser-VM decision smoke: passed; no Node built-ins.
- Model inference equivalence: passed; separated scorer returns the same R455 predictions as the original training-module implementation.
- UI safety smoke: passed; Start/Tick stay locked while Stop remains operable.
- Production build: intentionally blocked; no userscript was emitted.

## Training/evidence separation

- Frozen R455 model ID: `ea79917ba91fd1bbecfb6921f70308d716b4b776c29d1bec251cace00a8790e9`.
- R455 receipt status: `trained_and_frozen_synthetic_research_policy`; source-domain authentication false; production eligibility false.
- R457 WPR receipt records a synthetic-only population-matrix Gate C result, but explicitly no real-match qualification and no production qualification.
- Both large receipts are excluded from the browser decision and headless runtime builds; they are in the separate training/evidence package.

## Qualification and production lock

The 960-profile class × mode × resource matrix remains Tier 1 synthetic-only: 6,963 candidate rows, 4,810 unresolved and 752 excluded; complete candidate domains 0/960; Tier 0 roots admitted 0. No labels/splits or model fit were produced from this matrix.

No Gate Q/P/D/E pass is claimed. Training, calibration, promotion and final release remain unauthorized. Production action submission is disabled and activation is unauthorized. The userscript build is also blocked until a reviewed browser host adapter exists.

## Local deliverables

- Modular source ZIP SHA-256: `005756edde7f05b9886969ddf02a7b89c847f2804835ca34121c240635c361ee`
- Build preview ZIP SHA-256: `0116c07d5891f8dc5cbaf3cf8f2b141383a7b76b1e19980d4f82c3c1418ed0b8`
- Separate R455 training/WPR evidence ZIP SHA-256: `f625c307000ca96522ad8b0bfac0aac3a527f08e7def1deec466a856322d90d5`
- Original R508 reproducibility evidence ZIP SHA-256: `49b7a8a551f5264b950ec7d2ec1bbd52456354876bef0270df82dd03ad4c248e`

Keep `work/` small: this status page and one current manifest only. Do not add run-numbered reports, matrix dumps or receipt archives here.
