# WPR Annex A v2 evidence contract

This document describes the offline evidence expected by
`engine_selfplay_wpr_population_r419.js`. It does not authorize training,
calibration runs on qualification populations, candidate promotion, any Plan 06
gate, production submission, or activation. The thresholds and gates remain
defined only by `PLAN.md` Plan 06 / Annex A v2.

## Required six-cell matrix

Produce six independent cell evaluations. Do not pool or reweight rows across
cells:

| Population ID | Match mode |
| --- | --- |
| `engine_vs_defense_ai` | `1v1`, `5v5` |
| `engine_plus_game_ai_teammates_vs_defense_ai` | `1v1`, `5v5` |
| `engine_vs_engine` | `1v1`, `5v5` |

Every cell is evaluated against its own natural-prevalence final holdout. The
model, opponent, Engine, simulator, configuration, and data identities must be
frozen and reported by SHA-256.

## Disjoint root partitions

The split manifest has exactly four nonempty, unique root-cluster lists:

- `trainingClusters`: roots used to fit the WPR model.
- `modelSelectionClusters`: roots used for model selection.
- `calibrationClusters`: roots used to fit the calibrator against predictions
  from the already-frozen WPR model.
- `finalTestClusters`: untouched roots used for final metrics.

All four partitions carry exact initial-state SHA-256 inventories. Training
roots are reproduced from the frozen model's training rows, calibration roots
from the held-out calibration binding, and final-test roots from the
integrity-protected holdout rows. Model-selection roots are reproduced from a
separate `modelSelectionEvidence` receipt and its exact `rootRows`; they may
not be supplied only as manifest declarations.

The model-selection receipt binds the population cell, normalized
`populationDomainContract` body and digest, the complete per-cell artifact
hash bundle, the explicit `classRosterContract` body/digest, selected frozen
model hash, candidate-model hash set, selection-rule ID, selection-result
artifact SHA-256, root-row digest, and sorted cluster/root-hash inventories.
The evaluator independently revalidates that receipt at the cell and matrix
boundaries. The selected model must be the final frozen WPR model and exact
root rows must reproduce both manifest inventories. Retain the selection-result
artifact identified by `selectionResultSha256` for independent review.
This receipt binds what was selected; it does not independently replay or
qualify the candidate-selection algorithm.

No independent root cluster may occur in more than one split partition,
and no exact initial-state root hash may be assigned to more than one cluster.
Different exact root hashes may belong to one cluster when they share mirrored
or derived ancestry; they remain one independent bootstrap unit. Count split,
sample-floor and whole-root bootstrap independence by unique cluster IDs, never
by rows or the number of root hashes within a cluster. Root hashes are
hexadecimal byte identities and are compared case-insensitively. The final-test
cluster/root-hash inventories must exactly equal the observed binary plus
non-binary terminal inventory. Hash the canonical split core, including the
complete artifact bundle and both normalized contract bodies, with
`finalSplitManifestSha256V2(core)` and include the result as `sha256`.

The §7.2 root/cluster ancestry correction is implemented in child PR #144,
stacked directly on the frozen Plan 06 parent PR #141. The held-out calibration
artifact is version 2 and persists a canonical `calibrationRootClusterPairs`
inventory: every exact root hash maps to exactly one cluster, while multiple
distinct root hashes may share one independent mirrored/derived-ancestry
cluster. The mapping is reconstructed and checked at calibration fitting,
binding verification, cell-evidence validation, and six-cell matrix validation.

Do not mark §7.2 complete until #144 has independent review and is integrated
into #141 on this exact base, with exact-head repository preflight, modular
integrity/build, smoke/equivalence, and fail-closed checks passing.

Use `fitWprPopulationCalibration({ model, trainingRollouts,
calibrationRollouts, domainContract })` for the separate-root binding. The
calibration rollouts must match the frozen model's policy and simulator identity,
and neither their cluster IDs nor initial-state hashes may overlap model-training
roots. The version-2 artifact records the held-out calibration rows digest,
calibration-only root IDs, and the canonical root-to-cluster pair inventory.
Do not use the final holdout for calibration fitting.

## Cell row shape

Each final-holdout row must contain the following source evidence:

| Field | Required meaning |
| --- | --- |
| `observationId` | Unique immutable observation identifier within the cell |
| `populationId`, `matchMode` | Exact cell identity |
| `y` | Decisive binary label: 1 for ally win, 0 for enemy win |
| `rawP` | Raw probability replayed from the frozen WPR model |
| `p` | Calibrated, pre-clipping probability replayed from the bound calibrator |
| `unclippedP` | Optional explicit copy of `p`; when present it must be finite and exactly equal to `p` |
| `cluster` | Independent initial-state root-cluster ID |
| `rootSha256` | SHA-256 of the initial-state root identity |
| `features` | Exact frozen-schema feature vector used for prediction |
| `featureVectorSha256` | SHA-256 digest of `features` |
| `classId` | One of the twelve supported classes |
| `terminalOutcome` | Outcome record with `decisive: true`, `result: ally` or `enemy`, and immutable outcome identity |
| `terminalOutcomeSha256` | SHA-256 digest of `terminalOutcome` |
| `subgroupDimensions` | Class, roster size, alive counts, controller counts, supported state |
| `artifactHashes` | Cell artifact identities, matching the cell-level values below |
| `rowSha256` | Integrity digest from `finalHoldoutRowSha256V2(row)` |

The validator recomputes the feature digest, raw prediction from the frozen
model, calibrated prediction from the bound calibration artifact, terminal
label digest, and row digest. A supplied hash is not accepted as a substitute
for replay. Duplicate observation IDs, duplicate terminal-outcome hashes,
root-hash/cluster aliasing, row weights, sample weights, class weights, and
importance weights are rejected.

Draws and non-decisive outcomes are not binary holdout rows. Record their counts
separately in the originating evaluation/report; do not silently convert them
to wins or losses or include them in the decisive-outcome denominator.

### Cell artifact hashes

The `artifactHashes` object binds the ten independent Plan 06 §7.1 identities:

`engine`, `policy`, `wpr`, `featureSchema`, `simulator`,
`opponentPolicy`, `populationContract`, `classRosterContract`,
`configuration`, and `dataManifest`.

`calibration` is also bound as additional calibration provenance; it is not a
substitute for any of the ten Plan identities. The `populationContract`
hash is the canonical `validatePopulationDomain` digest. The separate
`classRosterContract` digest is reproduced from the explicit contract body
described below.

The `wpr` hash must equal the frozen model's `modelSha256`; the
`featureSchema` hash must equal the digest of the frozen model's ordered
`featureNames`; `populationContract` must match the population-domain
contract; and `calibration` must equal the bound held-out calibration artifact
digest. Every row-level artifact hash map must match the cell-level map.

The following minimums are checked per cell: 200,000 decisive final outcomes,
20,000 independent root clusters, at least 10,000 outcomes of each class, and
at least 5,000 outcomes across at least 500 independent roots for every one of
the twelve supported classes. These are admission floors, not evidence that a
cell passes the metric thresholds.

## Evaluation manifest

Pass these exact declarations in `evaluationManifest`:

```js
{
  finalTestNaturalPrevalence: true,
  finalTestReweighted: false,
  calibrationTouchedFinalTest: false,
  postHocBinSelection: false,
  rawAndCalibratedMetricsBothRequired: true,
  bootstrapMissingClassMethod:
    'reject_and_redraw_whole_root_clusters_until_both_classes',
  bootstrapSeedProtocol:
    'veyra_plan06_wpr_v2_cell_scoped_bootstrap_seed_v1'
}
```

The final bootstrap is a deterministic, whole-root-cluster resample with
20,000 accepted replicates. Its seed is fixed before final-holdout evaluation by
the declared protocol: `veyra_plan06_wpr_v2_cell_scoped_bootstrap_seed_v1:<populationId>:<matchMode>`.
The six cells therefore receive six distinct, reproducible seeds. The evaluator
rejects caller-selected alternate seeds, stores the seed in the cell evidence
binding, and the matrix gate verifies the exact cell-scoped seed. Do not sweep
seeds or select a favorable bootstrap realization. A draw that lacks either
outcome class is rejected and redrawn as a whole-root sample. A replicate with nonconvergent calibration
diagnostics or an undefined metric fails the interval computation rather than
being silently discarded. The bootstrap output records its seed, attempted
draws, class-deficient redraws, accepted replicates, and intervals. The six-cell
matrix gate independently requires exactly 20,000 finite samples for every
preregistered metric, the declared conditional whole-root method and redraw
rule, the 99% confidence level, and interval endpoints that reproduce from the
submitted samples; a caller cannot lower a self-declared minimum to bypass the
20,000-replicate floor.


At the matrix boundary, class floors are recomputed from the complete prediction
audit: every one of the twelve supported classes must have at least 5,000
outcomes and 500 distinct root clusters, and class counts must sum to the cell
holdout denominator. Raw pre-calibration and final calibrated metric summaries
are both required and are independently reproduced from the audit; the legacy
`metrics` alias must equal `calibratedMetrics`. The receipt binds class
evidence, prediction audit, raw metrics, calibrated metrics, artifact hashes
and holdout digests. Caller-supplied per-class `pass` flags and calibrated-only
metric objects cannot qualify a cell.

## Required subgroup strata

Every holdout row must bind all five dimensions in its integrity-protected
`subgroupDimensions` object:

- `classId`: one of the twelve supported classes.
- `rosterSize`: positive integer; one-player rosters are valid for 1v1.
- `aliveCount`: nonempty tree of nonnegative integer counts.
- `controllerCounts`: nonempty tree of nonnegative integer counts.
- `supportedState`: string or structured state value.

The subgroup manifest predeclares one equality-filter stratum for every
observed value in each dimension. Each definition has a unique `stratumId`
and a one-key `equals` object, for example
`{ stratumId: 'roster-one', equals: { rosterSize: 1 } }`. Definitions and IDs
are sorted by `stratumId`; the manifest digest is computed with
`subgroupManifestSha256V2(core)`. The evaluator derives the observed strata
from the actual holdout and rejects omitted, invented, merged, or misassigned
strata. For each stratum, the submitted observation-ID set must equal the full
set of final-holdout rows matching its predeclared filter (not a subset); omission
or addition fails closed. Each subgroup row must also match the final holdout by
observation ID, row digest, outcome, cluster, and predictions.

Strata below 5,000 outcomes or 500 independent roots are descriptive only and
do not enter subgroup qualification. Descriptive output still reports raw and
calibrated statistics where computable. Eligible strata report metrics,
intervals, prevalence, counts, and missingness. Subgroup membership and
missingness are not inferred from a caller-supplied stratum label alone.

## Reading the output

`evaluateWprCellV2(input)` returns the raw and calibrated point metrics,
reliability tables, probability clipping audit, split/artifact receipt,
subgroup results, and bootstrap intervals. It deliberately does not set
`wprQualified` true at the individual-cell layer.

Pass the six cell results to `qualifyWprMatrixV2(cellResults)`. The matrix
gate verifies the six-cell structure and shared Engine, policy, feature-schema,
and simulator identities; checks the point estimates and the 99% one-sided
bootstrap bounds; and applies Holm step-down adjustment at family-wise alpha
0.01 across the six cells and primary metric families. The maximum absolute calibration gap is computed across every
preregistered reliability-bin set: fixed-width 20, fixed-width 50,
tie-safe adaptive 20, and tie-safe adaptive 50. Every bin with at least 1,000
outcomes contributes to the maximum, regardless of which binning scheme it
belongs to. It is a point-estimate gate only, as specified by Annex A; it is
not part of the bootstrap confidence-bound family. The legacy
`maxAbsCalibrationGap50` field remains a separate fixed-50 diagnostic and is
not used for qualification.

A qualified evaluator result is still only offline WPR evidence. Source
authentication, Strategic Move qualification, Gate Q, Gate P, Gate D, and
Gate E remain separate Plan 06 requirements.


## Strict probability-audit fields

`unclippedP` is optional only when absent. If the property is present, null, nonnumeric, non-finite or out-of-range values are invalid and must not fall back to `p`. When an external row supplies both `p` and `unclippedP`, the two source probabilities must agree. A supplied `probabilityWasClipped` flag must be boolean and agree with the clipping decision derived from the unclipped probability; it cannot override that decision. The normalized internal row may then carry the clipped `p` alongside the retained `unclippedP` and derived flag.

## Exact weighted implementation of whole-root bootstrap draws

The v2 bootstrap may compute a resample using integer root-cluster multiplicities rather than materializing duplicate outcome rows. The random stream still makes exactly one draw for each independent root-cluster slot; selected roots remain whole, and a root selected `m` times contributes every one of its original outcomes exactly `m` times. The implementation pre-aggregates outcome counts by calibrated probability tie, retains the same sorted score support, and computes weighted sufficient statistics for the unchanged metrics.

This is an exact computational representation of the same empirical cluster-bootstrap resample, not analytic observation weighting, within-root resampling, case-control reweighting, or a change to the conditional redraw rule. A seeded regression test compares every metric sample and the conditional redraw count against the expanded-row reference algorithm. The method, seed protocol, 20,000 valid-replicate requirement, percentile intervals, class-deficiency rejection rule, and Annex A thresholds remain unchanged.

## Source-bound bootstrap receipts and deterministic replay

Each v2 bootstrap receipt binds the exact normalized calibrated input rows: binary labels, evaluated and unclipped probabilities, clipping provenance, root-cluster IDs, initial-state root hashes and final-holdout row hashes. Its digest commits to the resampling method and integer-multiplicity computation, RNG schema, clipping epsilon, canonical cell seed, whole-root redraw accounting, every metric sample array and the 99% percentile endpoints. The matrix verifier independently reconstructs the input digest from the prediction audit and verifies the receipt, the 20,000 accepted-replicate contract, attempt/redraw accounting, root count and percentile endpoints before a confidence bound can contribute to qualification. A malformed receipt without object-valued sample and interval containers, or one that cannot be canonically hashed, is rejected as invalid evidence without throwing through the matrix gate.

verifyWprBootstrapReplayV2(rows, receipt) reruns the bounded bootstrap and requires exact reproduction of sample arrays, intervals and receipt digest. The confirmatory verifyWprBootstrapCellReplayV2(populationId, matchMode, rows, receipt) additionally requires the canonical seed for that exact population/mode and the full 20,000-replicate contract. Confirmatory audit must invoke the cell-aware replay verifier for each of the six cells using the exact final-holdout rows. A digest is an integrity check, not a signature or proof by itself that execution occurred.

The legacy R419 subgroup diagnostic helper retains its row-wise calibration fit and remains separate from the optimized v2 grouped-score calculation. Descriptive subgroup Brier and log-loss diagnostics must remain available below qualification floors.


## Non-binary terminal outcomes

Every V2 cell evaluation must supply `nonBinaryOutcomeAudit`, including an
explicit empty array when no non-binary outcomes occurred. Draws and other
non-binary outcomes are retained separately; they are never converted to
wins/losses and never enter binary Brier, log-loss, calibration, discrimination,
ECE, subgroup, class-floor, or whole-root bootstrap calculations.

Each audit row binds:

| Field | Required meaning |
| --- | --- |
| `schema` | `veyra.wpr.v2.non_binary_outcome_row.v1` |
| `observationId` | Unique immutable observation ID, disjoint from binary rows |
| `populationId`, `matchMode` | Exact six-cell identity |
| `outcomeType` | `draw` or `non_binary`; classification must match the source result |
| `sourceOutcome` | Exact source result string, matching `terminalOutcome.result` |
| `reasonCode` | Non-empty source reason, matching `terminalOutcome.reasonCode` |
| `terminalOutcome` | Original terminal record; `decisive` must be false |
| `terminalOutcomeSha256` | Digest of the complete terminal outcome record |
| `cluster`, `rootSha256` | Initial-state cluster and canonical root-byte identity |
| `artifactHashes` | All ten frozen cell artifact identities |
| `rowSha256` | Digest from `nonBinaryOutcomeRowSha256V2(row)` |

The evaluator rejects duplicate observation IDs and terminal-outcome digests,
binary/non-binary identity collisions, source/category/reason mismatches,
decisive records in the audit, artifact mismatches, malformed row digests, and
root hash/cluster aliases in the combined holdout. It sorts the normalized
audit by observation ID and derives `binaryOutcomeCount`, `drawOutcomeCount`,
`otherNonBinaryOutcomeCount`, `totalNonBinaryOutcomeCount`,
`nonBinaryRootClusterCount`, and `auditSha256`.

The cell receipt carries the exact normalized final-test inventory:
`finalTestRootClusters`, `finalTestRootHashes`, and
`finalTestRootInventorySha256`. These lists are the union of decisive binary
and non-binary-only observations. The matrix independently reconstructs both
lists from the two row sets and verifies exact membership and the inventory
digest—not just the combined cluster count. The binary denominator and binary
root count remain decisive rows only; the combined final-test root count can
therefore be larger. A digest establishes content integrity, not source
authenticity or proof that execution occurred.

This is evaluator engineering only. It does not authorize opening or scoring
the pinned final holdout, training or calibrating a confirmatory model, or
changing any Plan 06 sample floor or qualification gate.


## Plan 06 §7.1 receipt identity crosswalk

Every cell-level receipt must bind the same ten Plan 06 identities, not only
the outer metric digest. The normalized WPR cell carries these identities
through the following layers:

1. **Population/controller identity:** `populationContract` is the
   `validatePopulationDomain` digest over population and mode, candidate,
   opponent and optional teammate policy identities, simulator, seed/label
   protocol, controller counts and starting-alive counts. The normalized
   `populationDomainContract` body is also carried so the cell and matrix
   can independently reproduce that digest.
2. **Class/roster identity:** `classRosterContract` is a separate identity.
   The current declared schema scopes it only to the global twelve-class
   supported universe. The repository has no canonical roster-composition
   manifest or producer: `producer` is explicitly
   `external_manifest_not_registered_in_repository`,
   `compositionStatus` is `NOT_IMPLEMENTED`, and
   `sourceAuthentication` is `unauthenticated_until_gate_d`. The
   supplied manifest SHA-256 is an external content identity only. It does not
   authenticate actual roster composition, class prevalence, equipment, or
   class/resource mappings. The class/roster source must be admitted at Gate D;
   do not infer it from reference-only `skill_book.json` membership.
3. **Source outcome rows and prediction audit:** each input binary final-test
   row and each non-binary terminal row carries the complete artifact hash
   bundle plus the normalized population-domain and class/roster bodies, and
   explicit `populationDomainContractSha256` /
   `classRosterContractSha256` fields. Its row digest binds all of those
   fields. Cell validation independently reproduces both contract digests and
   compares them to the frozen cell identities. To keep a 200,000-row
   prediction audit bounded, the derived binary prediction-audit projection
   keeps the complete per-row `artifactHashes` map plus
   `artifactIdentitySha256`, `rowPopulationContractSha256`, and
   `rowClassRosterContractSha256`, but omits the repeated contract bodies.
   The matrix recomputes and checks the full hash map and both contract digests
   for every row against the single canonical contract bodies in cell/sample
   evidence. The complete contract bodies remain in the split, cell sample,
   model-selection and calibration receipts.
4. **Model selection and calibration:** each nested receipt carries and
   validates the complete artifact bundle and both contract bodies. The
   calibration binding digest is recomputed from those fields and the disjoint
   training/calibration root inventories. Calibration remains extra provenance,
   not a Plan §7.1 identity.
5. **Final split:** the canonical split body/digest contains all cluster/root
   partition lists, the full artifact hash bundle, the normalized population
   domain, and the class/roster contract. Cell validation compares it to the
   cell identities; matrix validation replays it against the complete
   binary/non-binary final-test union and the independently checked training,
   model-selection and calibration receipts.
6. **Cell and matrix evidence:** the sample evidence and metric-evidence
   binding carry the full split and calibration bodies, model-selection receipt,
   row-level audit identities and the complete artifact bundle. The six-cell
   matrix revalidates each nested receipt. Re-signing an outer metric digest
   cannot repair a changed or omitted nested identity.

`tests/wpr-annex-a-v2-hardening.cjs` exercises the public
`validateWprCellEvidenceV2` boundary with a deterministic synthetic fixture
at the 200,000-outcome / 20,000-root sample floors, including all twelve
per-class floors and receipt replay. That is evaluator contract coverage only:
it is not a WPR qualification run, model training/calibration, source
authentication, or permission to read the pinned final holdout.

No numeric threshold, population, split law, confidence level, bootstrap
replicate count, evidence tier, gate dependency, or release permission changes.
