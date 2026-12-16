# Evidence, provenance and evaluation

**Execution authority:** [Locked Operating Plan 07](../PLAN.md). Evidence meanings are stable; old Plan 06 tiers and thresholds remain historical and are not silently reused.

## Evidence classes

| Class | Positive use | Limits |
|---|---|---|
| Current controlled-actor state | Decision-time fields and private inventory returned for that authenticated actor | Does not describe other players' private inventories; bind account, side, turn and time |
| Server action outcome | Acceptance/rejection of one exact request; correlated state/logs show transition | Does not enumerate every legal action or define all mechanics |
| Current spectator observation | Public roster, visible events/logs and match state | Does not expose participant private inventory or spectator action authority |
| Historical observational corpus | Historical events, edge cases, schema coverage and version differences | Not automatically current rules, complete kit inventory, action legality or future probability |
| Engine/model reconstruction | Reproducible behavior of a pinned implementation | Proves that implementation's behavior, not current game truth |
| Synthetic assumptions | Stress tests, sensitivity and plumbing experiments | Never silently promoted to observed facts |
| Attributable current source/rule | Exact behavior/rule defined by a versioned source | Limited to what that source establishes; does not prove server acceptance |

## From missing fields to useful simulation hypotheses

A source field that is not emitted is an evidence gap, not proof that the mechanic has no value or no behavior. Do not coerce it to zero/false, and do not stop the entire offline analysis. Use observed behavior and context to construct clearly labelled alternative completions:

1. Preserve the observed record exactly, including the missing field.
2. Identify contextual facts that constrain the missing value (actor/target/side, action/event kind, turn boundary, roster, resource/effect markers, before/after outcomes and any independent same-match record).
3. Write the hypothesized mapping explicitly. Link observed rows/source fields, identify assumptions and list plausible alternatives/counterexamples. Prefer multiple scenarios; include a “leave unknown” variant where useful.
4. Apply each hypothesis only to cloned simulator state and run it as a separate world. Report results that stay the same across worlds and results that change, including ranking/utility ranges. Do not mutate original evidence or silently collapse alternatives to one default.
5. Mark the whole set as bounded/incomplete unless its coverage is independently supported. No probabilities are implied by scenario counts or historical frequencies.

This lets research progress when the client does not expose a direct field. It does **not** promote the proxy to observed game truth. An explicitly research-only analysis mode inside the eventual userscript may evaluate separate hypothesis worlds and surface scenario-conditioned outcomes/ranking ranges. That output must remain visibly hypothesis-only and must not enter live legal-candidate generation, action recommendations or selection for submission, submission eligibility, server-authorization checks or transport. Keep hypothesis-only results out of evidence-backed mechanics, confirmed R489 coverage, training labels/metrics, production recommendations and qualification scores. Promotion requires independent evidence validation through the evidence → semantic contract → single maintained Engine path → positive/negative/boundary/interaction tests chain; approval alone changes no evidence class. An unresolved mechanic can have a useful simulator model and several testable hypotheses while its current-viewer action remains unavailable.

## Required provenance

Bind, where available: source/archive hash; shard/file/line or response identity; build/version and capture time; match/turn/actor/side/viewer perspective; cursor/sequence and interval completeness; parser/schema/transformation versions; raw vs structured vs derived provenance; and absent/null/empty/zero/false/malformed/stale/not-emitted disposition.

A field named `derived` is not an independent observation of the underlying mechanic. Frequency is not legality or probability. Not observed is not the same as absent or impossible.

## Existing Parquet corpus

The immutable source archive `ezyZip.zip` is pinned at SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`. Corrected conversion [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681) verified 20/20 CRCs and parsed 7,581,330 valid rows with zero blank/malformed lines. Family totals: logs 7,016,751; matches 29,756; turns 492,520; raw 42,296; misc 7. Every Parquet row passed source-lineage verification in [#47826188036](https://github.com/AEG-1/veyra-model/actions/runs/47826188036).

The existing Parquet bundle is Actions artifact `16062205690` and is the input to current family analysis. Match/log analysis continues in [PR #248](https://github.com/AEG-1/veyra-model/pull/248); turns/raw/misc analysis continues in [Issue #252](https://github.com/AEG-1/veyra-model/issues/252). These are shared work threads, not exclusive ownership. Current primary accountability and availability are in [the live dispatch queue](https://github.com/AEG-1/veyra-model/issues/492); any contributor may help, review or take over. Do not reconvert unchanged data.

The older run #47737119808 remains historical diagnostic only; its earlier converter incorrectly classified rows as `misc`. It is superseded by v1.0.3 conversion #47816824681.

Privacy scan [#47885025626](https://github.com/AEG-1/veyra-model/actions/runs/47885025626) completed and produced sanitized receipt `16092340933`. It reports personal-data-like and participant/identifier-field patterns and does not authorize raw Parquet publication. This restricts publication, not aggregate-only internal research. No privacy clearance is claimed.

## Binary WPR label semantics

The maintained Engine self-play learner predicts **the win probability for the policy's own side conditional on a decisive terminal result** (`policy_side_win_conditional_on_non_draw`). R273 labels outcomes relative to the current policy seat: `ally` means that policy's own side won and `enemy` means its own side lost, including when the policy is seated on the global enemy side after the seat swap. This is not a global ally-side result or an unconditional match win probability. Draw outcomes remain in the source rollout/training identity and are counted explicitly, but are excluded from binary fitting and binary scoring. Each model and evaluation receipt reports total rollouts, decisive outcomes, draws, policy-side wins and opponent-side wins; policy-side win prevalence and the draw rate use their respective explicit denominators. Brier, log loss, accuracy, AUC and ECE are calculated over decisive non-draw outcomes only. The learner requires at least five independent roots with decisive outcomes for training and at least two for evaluation. Model and evaluation receipts keep the all-root, decisive-root and draw-only-root counts distinct; draw-only roots remain visible in overall leakage accounting but do not satisfy these binary-metric floors.

This documents the current learner contract, not a Plan 07 pilot protocol or qualification result. An unconditional win-probability target or three-class win/draw/loss model requires a separately specified prediction target, model and evaluation contract. Draw exclusion does not authorize treating draws as losses or silently dropping their denominator.

## Historical PvP WPR readiness — excluded from fitting

The existing pinned historical cohort was re-audited on protected main in run [#48397025128](https://github.com/AEG-1/veyra-model/actions/runs/48397025128), reusing the verified Parquet source [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681) without reconversion. The aggregate WPR readiness receipt is [artifact 16333192262](https://github.com/AEG-1/veyra-model/actions/runs/48397025128/artifacts/16333192262).

Its disposition remains **`not_fit_shared_root_ancestry_unverified`**; qualification is **`not_assessed`**. Specifically:

- The raw family has 42,296 snapshots: 56 player-perspective and 42,240 spectator-perspective. The candidate preterminal feature condition is explicitly spectator perspective plus `match.ended === false`; the 12,082 preterminal feature/label matches therefore do not supply controlled-actor decision-time state. 95 of those matches lack candidate turn-actor identity.
- The prediction target is described as same-match terminal side, but prediction time and forecast horizon are `not_established`; there is no source-supported snapshot ordering. The audit did not use timestamps or turn numbers as prediction time.
- Match-summary `result/winner` to raw `winner_side` semantic mapping is `not_established`.
- No source-supported shared-root/ancestry key is validated. `matches.d.sessionId` has only three distinct candidate values and is not validated as a root key. The actor-component candidate grouping yields six components, with the largest holding 99.9249% of eligible matches; the four-way development/model-selection/calibration/untouched split is not feasible.

No historical WPR fit, calibration, holdout evaluation or qualification is authorized by this receipt. Keep the historical cohort excluded unless new source evidence establishes a valid prediction-time/label contract and independent shared-root ancestry. This does not block the separate simulator-native Stage D path: its roots and splits must be bound to the maintained Engine root producer and evaluated under the Plan 07 pilot protocol.

## Evaluation rules

1. State exact scope, denominator and baseline.
2. Separate compatibility, observability, server acceptance, decision quality, tactical outcomes and operational readiness.
3. Historical human choices/winners are behavior observations, not optimal-action labels.
4. Keep synthetic simulator results separate from observed-game results.
5. Establish pilot variance and intended risk before confirmatory metrics/sample sizes.
6. Preregister confirmatory protocols before inspecting confirmatory outcomes.
7. Prevent actor/match/root ancestry leakage in independent splits.
8. A narrow result applies only to the demonstrated family/mode/runtime; it does not qualify the entire Engine.

## Current status

- Data dissection, current-client capture and parallel Actions orchestration run independently.
- Plan 07 defines separate decision-policy, WPR and integrated-quality measures. The maintained binary WPR learner's target/draw handling and denominators are documented above; pilot-derived confirmatory thresholds are not yet preregistered, and no WPR fitting/calibration or model qualification is claimed.
- Old Plan 06 receipts keep their historical definitions.
- Live gameplay action submission and production activation remain separate runtime/release decisions.
