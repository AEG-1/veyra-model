# Evidence, provenance and evaluation

**Current governing authority:** [Operating Plan 07](../PLAN.md), active on `main` since PR #151. [Plan 06](../history/PLAN_06_LOCKED.md) is preserved as historical context; its old tiers, gates and Annex A thresholds are not automatically the current evaluation protocol.

## Evidence classes

| Class | Positive use | Limits |
|---|---|---|
| Current controlled-actor state | Decision-time fields and private inventory returned for the authenticated actor | Does not describe private teammate/opponent inventory; must be bound to exact account/side/turn/time |
| Server action outcome | Acceptance/rejection of one exact request; correlated events/state show observed transition | Does not alone enumerate every legal action or define all mechanics |
| Current spectator observation | Public roster/display/log observations with perspective/cursor/time | Does not expose participant private inventory or spectator action permissions |
| Historical observational corpus | Observed historical skills/events/edge cases, schema coverage and version discrepancies | Not current canonical rules, complete kit inventory, legal-action proof or future probability |
| Engine/model-derived reconstruction | Reproducible behavior of pinned R508/model/code | Proves that implementation's behavior, not current game truth |
| Synthetic assumptions/hypotheses | Explicit stress, sensitivity and plumbing experiments | Never silently promoted to observed facts or current rules |
| Current authoritative source/rule evidence | The exact rule or field actually defined by a versioned attributable source | Scope limited to what that source establishes; cannot substitute for request acceptance |

These are source classes, not an ordinal ranking where any one source answers every question. For example, a server acceptance response establishes that request's acceptance, while a current controlled-actor payload establishes that actor's returned inventory; neither alone supplies the whole game ruleset.

## Required provenance fields

Where available, bind observations to:
- archive/source hash and shard/file/line or response identity;
- game/build version and capture time;
- match, turn, actor, side, viewer role and spectator/player perspective;
- event cursor/sequence and whether the interval is complete;
- parser, schema and transformation version;
- raw vs structured vs derived/model provenance;
- unknown/absent/null/empty/zero/false/malformed/stale/not-emitted disposition.

A log field named `derived` or a reconstructed model value is not an independent observation of the underlying mechanic. Frequency is not a legality rule or a probability distribution. Not observed is not the same as absent or impossible.

## Historical PvP corpus

The ~502 MB compressed / ~10 GB expanded historical development archive is available from the public [dataset release asset](https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip), pinned at SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`. Workflow [#47737119808](https://github.com/AEG-1/veyra-model/actions/runs/47737119808) verified source identity, CRC-checked all 20 members and parsed 7,581,330 nonblank lines. Family/schema acceptance failed because all rows were classified as `misc`. The 1,280-row outer-envelope sample is diagnostic, not population-wide acceptance. Phase 2 remains deferred; do not publish or rely on the diagnostic Parquet output.

The sample is predominantly spectator view. The 7,588 empty spectator `me.skills` arrays are expected private-inventory hiding, not a missing controlled-player read. The attacking-side team leader can set autoplay through the client; a spectator cannot. The 2,478 sampled true autoplay values do not demonstrate spectator capability. Current client AI-defense/timeout-cycle handling already exists and should be preserved/baselined rather than made dependent on autoplay.

## Evaluation rules

1. Start with compatibility and runtime baselines. State the exact scope and denominator.
2. Separate compatibility, field observability, request acceptance, decision quality, tactical outcomes, match outcomes and operational readiness.
3. Historical human actions/winners are behavior observations, not optimal-action labels.
4. Keep synthetic simulator results separate from observed-game results.
5. Establish pilot variance and intended decision risk before setting confirmatory sample sizes, subgroup floors, metrics and confidence bounds.
6. Preregister confirmatory protocols before inspecting confirmatory outcomes. Do not relax thresholds after observing results.
7. Use independent splits/holdouts only where they correspond to a defined product question and protect against actor/match/root ancestry leakage.
8. A narrow pass is scoped to that action family/mode/runtime; it does not qualify the entire Engine.

## Current status

- No successor evaluation thresholds have been approved.
- No WPR fitting/calibration or final model qualification is authorized in the current rebaseline.
- Old Plan 06 receipts keep their original historical definitions and cannot be relabeled as Plan 07 passes.
- The current client source/build is not available in the repository; modeled adapter contracts are not live-client verification.
- Production action submission and activation remain disabled.
