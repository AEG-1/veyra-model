# VEYRA product charter — owner-approved direction

**Owner decisions approved:** 2026-12-07  
**Execution authority:** [Operating Plan 07](../PLAN.md)

This charter records the approved product direction. Execution organization is defined by the locked Plan: persistent collaborative agents, parallel work and shared contributions across all areas. Role anchors are not exclusive ticket ownership. Bounded timeouts apply to automated jobs only, never to research or people. The charter imposes no sequential phase handoffs or routine owner-only task-start approvals.

## 1. Approved product decisions

| Decision | Approved direction | Implementation meaning |
|---|---|---|
| Primary surface | Browser userscript | Installable browser product; headless/offline tools support development and research |
| Controlled actor | One authenticated owner account, on its own turn; team-wide controls only for authorized leader | Pin account identity; revalidate fresh turn, side, life and server permission before a character action |
| Initial scope | Broad: solo and team/party; supported classes and action families | Do not impose arbitrary class whitelist; unsupported/uncertain actions remain unavailable rather than guessed |
| Autonomy | Autonomous (C) | Select and submit own-turn actions without per-action human confirmation |
| Win prediction | Essential (A) | Keep win-probability prediction as a core capability, distinct from action selection |
| Success | Best achievable, demonstrated against strong reproducible baselines | Prioritize decision/match quality, calibrated probabilities and operational reliability |
| Architecture | Modular browser Engine forward path; R508 historical/reference baseline | Reuse legacy behavior only where verified; offline tools are not the deployed product |

## 2. Actor, team and session boundary

- Bind the authenticated account identity at the beginning of a user-started run/match; stop if the account changes.
- Before each character action, require a fresh state proving the pinned account is the current turn owner, on the viewer's side, alive and permitted to act.
- Never issue character actions for teammates or opponents.
- Team-wide controls require both explicit leader identity (such as `viewer.is_party_leader === true`) and the corresponding server permission (such as `viewer.can_toggle_auto === true`).
- Match/queue initiation remains user-controlled. Autonomous operation begins after the user starts the run; unattended matchmaking is not approved.
- Party autoplay is separate from move selection and is not a dependency for core decision-making.

## 3. Success and evaluation

1. **Decision and match quality:** compare win/tactical outcomes against named reproducible baselines, with denominators, uncertainty and subgroup results.
2. **Win-probability quality:** measure Brier score, log loss, calibration and discrimination; keep raw and calibrated probabilities separate.
3. **Execution reliability:** wrong-account, wrong-turn and unauthorized submissions are zero-tolerance failures. Measure illegal/rejected actions, ambiguous outcomes, duplicate submissions, reconciliation and latency.

Do not claim state of the art without a fair current comparison. Do not invent confirmatory thresholds before a risk-based evaluation protocol is defined.

## 4. Skill catalogue and source provenance

The owner-supplied Veyra userscript snapshot is version **2.9.28-dev.8**, 386,890 bytes, SHA-256 `f55f79b99bfc09153a6788e95a2be2ce95a0e7de8f775bb03e3edc23cc27b140`. It is Veyra integration source, not the game's own current browser-client source or proof of live server behavior.

Structural comparison with `data/skill_book.json` found:
- 43/43 skill definitions and shared `barBonus`, `barBonusDef`, `roleOf` and `ult` values match.
- The userscript has 83 base class-kit membership cells; the catalogue has 87.
- The four catalogue additions are Revive for Cleric, Inquisitor and Saint, plus Taunt for Paladin.
- The three Revive cells retain their Research.23 capture-audited annotation; their capture files are unavailable for independent inspection. Paladin Taunt remains reference-only.
- The original `eng_v3dev.js` ancestor and model-building input lineage remain unverified.

## 5. Parallel execution and product boundaries

The historical Parquet analysis, credentialed current-client source capture and workflow automation proceed concurrently under [Operating Plan 07](../PLAN.md). No one waits for another workstream to finish.

- **Current client:** use the existing Actions capture source; no external game build is needed. Standard authenticated capture covers both lobby and battle page. Any team contributor with repository write access may dispatch it from reviewed `main`; no actor allowlist, actor-equality gate, first-attempt-only rule, separate battle opt-in or per-run owner approval is required.
- **Capture evidence:** inspect a bounded set of external JavaScript assets in memory and retain SHA-256, size/type and safe static signals plus sanitized read-only state/API shape summaries. Do not retain raw JavaScript bodies, authenticated HTML, raw state values, credentials, cookies, headers, CSRF material, HAR or screenshots.
- **Historical data:** the full Parquet conversion already exists. Analyze logs/matches and turns/raw/misc in parallel; do not reconvert. Aggregate-only internal analysis does not wait for publication review.
- **Engine integration:** connect observed mechanics to the modular Engine as reports arrive; label uncertainty and do not turn historical frequency into current legality.
- **Capture network:** one same-origin sign-in POST, then same-origin GET/HEAD only. Gameplay mutations, unknown routes and cross-origin redirects remain blocked; no game action or account/team setting is changed during capture.
- **Live runtime:** autonomous own-turn action selection/submission is the intended product behavior. Production activation remains a distinct release decision. It does not gate source capture, data dissection or internal aggregate analysis.

Routine engineering, tests, internal research and the approved capture workflow do not need another per-task owner opt-in, actor allowlist or separate approval comment. GitHub's normal repository write access and protected-main checks remain in force. Live gameplay submission and production activation retain their separate authorization/release boundaries.

## 6. Acceptance record

| Item | Direction |
|---|---|
| Browser userscript | Approved |
| Owner account, own-turn actor binding | Approved |
| Broad solo/team scope | Approved |
| Autonomous own-turn decisions | Approved as product target |
| Win-probability prediction | Essential |
| Modular browser Engine; R508 reference | Approved |
| Catalogue comparison | 43 definitions match; 83 base vs 87 catalogue memberships |
| Product decision | Approved 2026-12-07 |

The standing product objective and operating rules are in [Operating Plan 07](../PLAN.md). The live task queue and READY/BLOCKED/COMPLETE handoff point are in the [shared dispatch backlog #148](https://github.com/AEG-1/veyra-model/issues/148); [Current work status](../work/STATUS.md) is only a short snapshot. This charter is not a task-start gate.
