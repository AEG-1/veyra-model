# VEYRA product charter — owner-approved Phase 0 decision record

**Status:** **OWNER-APPROVED PRODUCT DIRECTION — 2026-12-07**  
**Authority:** [Operating Plan 07](../PLAN.md), especially §§0, 3, 4 and 6. **Decision owner:** repository owner. **Tracking:** [Issue #169](https://github.com/AEG-1/veyra-model/issues/169).

This charter records the owner's seven product decisions. It defines the intended product and authorization boundary; it does not bypass sequential evidence, implementation, test or release gates.

## 1. Approved product decisions

| Decision | Owner decision | Implementation interpretation |
|---|---|---|
| Primary deployment surface | **Browser userscript (A).** | The installable browser userscript is the product surface. Offline evaluators and headless runners may support development, testing and research, but are not the primary deployed product. |
| Authorized controlled actor | **Only the owner's account, and only on that account's turn.** For team play, team-level operations are restricted to the authorized team leader. | Pin the authenticated account identity for the user-started run/match. Submit a character action only when the fresh response identifies that same account as the current turn owner, on the viewer's side, alive and authorized to act. Never act for a teammate or opponent. Team-level controls require explicit leader identity **and** the server permission flag. |
| Initial supported scope | **Broad scope: build what is needed.** | Target both solo and team/party play, all currently supported classes and relevant action families. Do not impose an arbitrary class whitelist. Ship in evidence-backed increments; an unsupported or uncertain action remains unavailable rather than guessed. |
| Autonomy | **Autonomous (C).** | The intended product selects and submits the controlled account's actions automatically on its own turn, without per-action human confirmation. This is a product requirement, not permission to bypass actor binding, freshness, legality, server reconciliation or release gates. |
| WPR / win-outcome prediction | **Essential (A).** | Retain match win-probability prediction as a core capability. Keep outcome prediction distinct from action selection; evaluate calibration and decision usefulness separately. |
| Product success | **State of the art / best achievable, demonstrated against strong reproducible baselines.** | Primary objective: improve decision and match outcomes. Also require high-quality win-probability estimates, robust action execution, and measurable reliability. See §2 for the evaluation dimensions. |
| R508 / modular disposition | **Choose the path that best reaches the product goal.** | Use the maintained modular Engine as the forward implementation architecture for the browser product. Keep R508 as a historical compatibility/reference baseline and reuse only behavior that survives verification. Treat headless/offline components as development and evaluation tools, not the deployed product by default. |

### 1.1 Actor, team and session boundary

The authorization boundary is intentionally narrower than the product's tactical scope:

- Bind a stable account/user ID at the start of an explicitly user-started VEYRA run or match. Stop and require a fresh user start if the authenticated account changes.
- Before every submission, require a fresh state whose current turn user ID equals the pinned account ID, whose turn side equals the viewer side, and whose actor is alive and permitted to act. Recheck match identity and action legality against that same state.
- Do not issue character actions for other team members, even when the controlled account is the party leader.
- Team-wide controls (including any party-level autoplay toggle) require both an explicit viewer.is_party_leader === true and the corresponding server permission such as viewer.can_toggle_auto === true. A permission flag alone is insufficient evidence of leadership.
- Match/queue initiation remains under the user's explicit control. VEYRA may operate autonomously after the user starts the run; this charter does not authorize unattended background matchmaking.
- Keep party autoplay separate from action selection. It is not required for the decision loop and must not be enabled by default merely to make the planner work.

### 1.2 Autonomy and release boundary

Autonomous action submission is the approved target behavior for the one bound account on its own turn. It does **not** mean that the current uploaded development script or any production build is automatically approved for live operation. Phase 1 must establish the current source/state/action contract; later implementation and offline behavioral tests must demonstrate the complete actor-to-request-to-result path; release hardening must verify the exact package, kill switch, rollback and permission behavior. No phase may be skipped.

## 2. Product success and evaluation

"Best possible" is an optimization objective, not a present-tense performance claim. Veyra must be compared against named, reproducible baselines using independent evaluation data and preregistered protocols.

1. **Decision and match quality — primary.** Measure win rate and tactical outcome uplift against the strongest reproducible baseline available for the same mode/class/population. Report denominators, confidence intervals and per-mode/per-class results. A model that predicts winners well but does not improve decisions is not automatically a better decision engine.
2. **Win-probability quality — required core capability.** Measure Brier score and log loss, calibration intercept/slope, reliability diagrams and discrimination on a defined target population. Report raw and calibrated probabilities separately. Compare against simple base-rate and existing-engine baselines. Lower Brier/log loss is better; acceptance thresholds must be selected and frozen from pilot variance and intended use before confirmatory evaluation.
3. **Execution and operational reliability — non-negotiable guardrail.** Measure wrong-account/wrong-turn attempts, unauthorized team controls, illegal or rejected actions, ambiguous responses, duplicate submissions, reconciliation failures, recovery behavior and decision latency. Wrong-account, wrong-turn and unauthorized submissions are zero-tolerance safety failures, not trade-offs against win rate.

Also track decision explainability, uncertainty handling, tactical consequences, coverage and page responsiveness. Do not claim "state of the art" without a fair, current, reproducible comparison. Do not invent numerical acceptance thresholds before a risk-based protocol is preregistered.

## 3. Evidence and authority agreement

Use the evidence classes and interpretation rules in [Plan 07 §4](../PLAN.md) **unchanged**. They remain the governing vocabulary:

- Current controlled-actor state supports only the same-response fields and private inventory for that authenticated actor at decision time.
- Server action outcomes establish the outcome of the exact request; correlated fresh state/logs are needed to establish the observed transition.
- Current spectator observations do not establish participant private inventory or spectator action authority.
- Historical corpus observations establish historical occurrence and coverage, not current rules, complete legality or probabilities.
- Engine/model-derived reconstruction establishes behavior of the pinned implementation, not current game truth without corroboration.
- Synthetic assumptions and hypotheses remain clearly labeled and cannot be promoted to canonical facts.
- Current source/rule evidence supports only what its attributable, versioned source explicitly defines.

Preserve source/build identity, timestamp, match/turn/account/side, viewer perspective, cursor/sequence, raw-versus-derived provenance, and distinctions among absent, null, empty, zero, false, malformed, stale and not-emitted. No evidence class is promoted into another without new evidence.

## 4. Skill catalogue provenance — owner-supplied source reconciliation

### 4.1 Owner-supplied Veyra userscript snapshot

The owner supplied ==UserScript==.txt on 2026-12-07. Its identity is:

- Userscript metadata version: **2.9.28-dev.8**
- Size: **386,890 bytes**
- SHA-256: **f55f79b99bfc09153a6788e95a2be2ce95a0e7de8f775bb03e3edc23cc27b140**
- Target pages: https://demonicscans.org/pvp.php* and https://demonicscans.org/pvp_battle.php*
- Source contains a modular core/adapter API v1, a website-state adapter, browser runtime, and the pvp_battle_state.php / pvp_battle_action.php integration paths.

This is a Veyra userscript source snapshot, **not** the game's own browser-client source or a captured live server response. The source documents the integration assumptions and implementation behavior; it does not independently establish that the current game server still emits or accepts those exact fields and requests.

### 4.2 Comparison with data/skill_book.json

The uploaded source contains an embedded const MODEL block. A direct structural comparison with the current repository data/skill_book.json established:

- All **43/43 skill definitions** are identical.
- The shared barBonus, barBonusDef, roleOf and ult values are identical.
- The userscript MODEL contains **83** class-kit membership cells. The catalogue contains **87**. The only catalogue additions are:
  - Revive in Cleric
  - Revive in Inquisitor
  - Revive in Saint
  - Taunt in Paladin

The three Revive memberships retain the catalogue's Research.23 capture-audited annotation; the referenced capture files are still unavailable for independent inspection. Paladin Taunt remains a reference-only membership. No catalogue values or evidence labels were changed by this comparison.

### 4.3 Provenance conclusion and remaining limit

The supplied snapshot is attributable evidence for the exact embedded MODEL data in Veyra userscript **2.9.28-dev.8**. It reconciles the skill catalogue as the 43-definition MODEL plus its 83 base kit memberships and four separately annotated catalogue memberships.

The embedded MODEL header says it was fitted on approximately 572,000 logged attacks / 15,000 matches and refers to build_model.py; the uploaded file does not include that builder or its input manifest. It contains no eng_v3dev.js string, original source locator or ancestor hash. Therefore the historical claim that this MODEL originated in an eng_v3dev.js MODEL block is now consistent with the matching embedded snapshot but the original file's identity and derivation remain **not independently verified**. The owner-described log-reconstruction provenance is preserved. This is the explicit remaining source-lineage limit; no further owner artifact is required to record the current catalogue relationship.

## 5. Phase and authorization boundaries

This charter approves the product direction, not unverified game facts or premature deployment:

- Phase 1 remains blocked until the game-side client/source or a sanitized current live state/action capture establishes the actual current contract. The supplied Veyra userscript is useful integration evidence but is not that missing game-side source/capture.
- Phase 2 historical corpus conversion remains deferred until Phases 0 and 1 are accepted and the all-misc classifier failure is corrected with representative validation.
- Modular implementation, R508 compatibility evaluation, vertical-slice work, mechanics promotion, calibration, holdout and qualification remain sequentially gated by Plan 07.
- Autonomous live submission is the approved product target, but the current development artifact is not thereby activated. No production activation occurs without the exact package passing the required phase and release gates.

## 6. Acceptance record

| Item | Owner decision / status |
|---|---|
| Deployment surface | Browser userscript — approved |
| Authorized actor / permission boundary | One pinned owner account; own turn only; team-wide controls only for verified leader — approved |
| Initial scope | Both solo and team/party modes; all supported classes and relevant action families, expanded by evidence — approved |
| Autonomy | Autonomous own-turn action submission — approved as product target |
| WPR value | Essential core capability — approved |
| Product success | Best achievable decision quality, calibrated WPR and zero-tolerance execution safety — approved |
| R508 / modular disposition | Modular browser Engine forward path; R508 historical/reference baseline; headless/offline internal tools — approved |
| Evidence/authority terminology | Plan 07 §4 retained unchanged |
| Skill-book provenance | Owner-supplied MODEL snapshot compared; 43 definitions and 83/87 kit cells match; four catalogue additions identified; original eng_v3dev.js ancestor remains unverified |
| Owner charter decision | Approved 2026-12-07 |

**Phase 0 decision content is complete.** The Plan 07 phase gate is satisfied when this record is merged with its exact-head validation; Phase 1 remains independently blocked.
