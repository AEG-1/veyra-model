# VEYRA architecture boundaries

**Status:** architecture map under the locked [Operating Plan 06](../PLAN.md); logical boundaries within one cumulative Engine, not a claim that the monolith has already been physically split into modules.

## Product shape

VEYRA is one deterministic-first, headless decision Engine. The current locally verified cumulative successor is R501 (immediate parent R500). Keep runtime behavior integrated; use the boundaries below to reason about responsibilities and contracts, not to create parallel deployable Engines.

## Logical responsibilities

### 1. Canonical rules and state

- The fixed skill definitions, class/resource rules, target rules, effects, state reducers and native schedulers define mechanics.
- Preserve the native state representation and reducer/provider paths.
- Derive legal actions from canonical rules plus complete decision-time state.
- Preserve absent, explicit null, zero, false, malformed and parse-failure as distinct conditions.

### 2. Decision-root and legal-action domain

- Produce actor-, side-, turn- and target-bound decision roots.
- Enumerate the complete legal-action set at each selected root; never prune root siblings to make a batch finish.
- Bind root identity, state, action set, simulator, policy, feature schema, assumptions tier and seed to immutable evidence identities.
- Unknown action-specific inputs fail closed only for the affected action envelope.

### 3. Strategic Move selector

- Selects among legal root actions using action values, counterfactual comparisons and rollout evaluation.
- Uses deterministic/no-luck references and paired rule-defined stochastic branches.
- Is evaluated independently using complete-action-set audits, reference convergence, top-choice agreement, ranking measures and regret.
- R455 is the frozen benchmark until a challenger passes the required promotion criteria.

### 4. WPR outcome model

- Predicts match outcome probabilities for a frozen population/policy.
- It is **not** an action selector and must not choose skills, targets or moves.
- Calibration is population-specific; do not transfer it across mode, controller composition, policy or simulator identity.
- Training, model-selection, calibration and final-test root clusters must be disjoint.

### 5. Evidence and qualification

- Tier 0: canonical/rule-derived synthetic evidence.
- Tier 1: explicit, manifest-bound synthetic assumptions for sensitivity and research only.
- Tier 2: separately reported alternative-mechanics hypotheses for unresolved non-scalar behavior.
- Preserve provenance, ancestry, manifests, hashes, class/mode coverage, root-cluster identity and terminal receipts.
- Unit tests establish only the behavior they exercise; no test receipt substitutes for required final-holdout evidence.

### 6. Runtime adapter and release safety

- Runtime authority is derived from authenticated actor, current turn ownership, live state and the plan's explicit team-leadership requirements.
- Request identity, idempotency, expected-turn checks, safe ambiguity handling, kill switch, health reporting and rollback are independent safety controls.
- Production-ready staging (Gate P) precedes dataset opening/source verification (Gate D).
- Production action submission remains hard-locked until the separate final authorization process (Gate E).

## Operating configurations

The same cumulative Engine supports three distinct controller compositions:

1. Engine vs game-managed Defense AI.
2. Engine controls one actor while the game manages teammates and opposing defenders.
3. Engine vs Engine using separately frozen policies.

Primary supported modes are 1v1 and 5v5.

## Data flow (logical)

`canonical rules + complete decision-time state`
→ `decision root + complete legal-action set`
→ `Strategic Move evaluation / counterfactual rollouts`
→ `selected legal action`

Separately:

`frozen policy + population-specific match evidence`
→ `WPR fit and calibration`
→ `independent holdout evaluation`

Evidence flows from immutable root/manifest identities into evaluators and qualification receipts. WPR outputs do not feed back as an action-selection shortcut.

## Important non-goals

- No meta-scouter triggers based on class pick share, skill-use frequency, matchup prevalence or popularity.
- No inference that a browser/spectator capture is a native pre-action simulator root.
- No silent promotion of Tier 1/Tier 2 assumptions to canonical rules.
- No external action submission from synthetic validation or a staging pass.
