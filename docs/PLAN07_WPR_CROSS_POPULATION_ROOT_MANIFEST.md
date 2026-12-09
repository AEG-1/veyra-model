# R419 cross-population source-root and split manifest

**Status:** source-contract validation for the Stage D simulator WPR pilot; not WPR qualification, source-root provenance or a new evaluator.

## Contract

R419 V2 cell-level validation requires a caller-supplied shared `veyra.wpr.v2.cross_population_root_cluster_manifest.v1` artifact spanning all three supported population contracts (`engine_vs_defense_ai`, `engine_plus_game_ai_teammates_vs_defense_ai`, `engine_vs_engine`) in both `1v1` and `5v5` modes.

The declared source identity contains a simulator version, root-generator ID/version and pinned seed-manifest digest. Each deterministic source-root identity is assigned one stable cluster across all six population/mode cells. Every cell has its own population-contract digest and population-specific initial-state digest for each root. One common train/model-selection/calibration/final-test split assigns every and only declared root cluster exactly once.

The validator checks the declared six-cell matrix, root-to-cluster consistency, unique population-specific initial-state digests, population-contract bindings, canonical manifest and source-registry digests, and complete/disjoint split assignments. The complete manifest digest must also be present in the WPR cell artifact hashes.

## WPR cell binding

`validateWprCellEvidenceV2()` requires the root-cluster manifest and its artifact hash. Each final-holdout row must carry its source-root digest, population-specific initial-state digest, cluster ID and simulator-version string. R419 verifies that the row maps to the selected population/mode cell, that its initial-state digest matches the declared manifest entry, that its cluster matches the stable declared cross-population mapping, that its simulator-version string exactly matches the manifest's declared `source.simulatorVersion`, that the row belongs to a final-test cluster, and that every source root assigned to final test appears in that cell. The per-cell split digest must equal the shared cross-population split.

The original rollout ingestion already verifies the initial-state snapshot against `initialStateSha256`. This R419 extension carries the digest, not a duplicate raw snapshot body, into evaluation evidence.

The existing R419 WPR metrics, calibration code, sample floors and separate `1v1`/`5v5` evaluation cells remain unchanged. The three Stage D axes (decision-policy quality, WPR quality and integrated outcome improvement) remain separately qualified.

## Provenance boundary

This PR is a validator-only increment. It checks that caller-supplied root/seed declarations are internally consistent and that each WPR row repeats the manifest's declared simulator version. It does **not** read the frozen simulator seed/root registry, produce the manifest from the actual simulator root/seed producer, or prove that the declared roots and WPR rows came from that same producer. The regression fixtures are synthetic and are not a Stage D pilot result.

The follow-on pilot runner must emit the manifest from the frozen simulator seed/root source and bind that exact manifest digest into every population/mode cell and run receipt before any WPR qualification attempt. Until that producer-to-row binding exists, this validator proves structural consistency only—not simulator provenance, predictive quality, action-policy quality or integrated match-outcome improvement. No historical `#272` rows are used.

## Regression coverage

`tests/engine-selfplay-wpr-root-matrix-r419.cjs` covers six-cell completeness, stable source-root-to-cluster mapping, distinct population-specific state digests, population-contract matrix digests, full/disjoint split assignment, row/root digest binding, unknown/missing roots, missing/malformed/mismatched simulator-version values and per-cell split divergence. It is registered in `npm run test:smoke`.

## R557 deterministic simulator source roots and receipt chain

The caller-supplied root-manifest validator is now complemented by the maintained R557 source generator. The single R419 entry point `generateSourceBackedRootMatrixR557({ populationContracts })` invokes the pinned producer and immediately validates its six-cell result; callers do not supply arbitrary seeds, base states, clusters, or receipt hashes.

- The frozen seed manifest contains 32 deterministic no-luck seeds, partitioned 8 each into training, model-selection, calibration, and final-test roots. The simulator version is read from the maintained counterfactual runner and must match the R419 population contract.
- R557 constructs a complete ten-combatant source root from the pinned seed using the Engine's `RandomStream` and canonical combatant factory. Its source receipt binds the generator ID/version/config digest, seed-manifest digest, seed ID/value/split, simulator version, base-state digest, initial actor, initiative digest, stable source-root identity, and shared cluster ID.
- Each of the three population contracts and both match modes is a deterministic descendant of the same source root. Population IDs and controller identities are part of descendant combatant IDs, so distinct population/mode cells do not collapse to the same state merely because their controller counts happen to match. Each descendant has its own receipt binding the parent source receipt, population/mode contract digest, controller/alive counts and exact descendant state digest.
- The root-cluster manifest carries the complete source and population receipts for all 32 roots in all six cells. The R273 runner verifies receipt-bearing scenarios before either seat-swapped match, includes the receipt identities in scenario identity, and attaches the exact receipts and hashes to each emitted WPR rollout row. R419 verifies complete receipts across the six cells, enforces one immutable source receipt per shared source identity and distinct population receipts per cell, binds each row to the exact population receipt, and returns a per-cell run receipt over the exact validated row-receipt set.
- `validateWprCellEvidenceV2()` requires source-produced R557 receipts by default and rejects an explicit attempt to disable that requirement. The lower-level `validateWprCellRootBindingsV2()` retains an opt-in strict flag so legacy caller-supplied structural manifests remain usable for diagnostics and historical compatibility only; they are not promoted to producer-backed evidence.

These receipts establish deterministic reproducibility from the versioned Engine root generator and pinned seed manifest. They do **not** establish authenticated game-client roots, historical matches, server-side participant identity, population representativeness, calibration validity, or model qualification. The generated domain is explicitly `engine_simulator`, labels are only available from completed Engine terminal outcomes, `sourceDomainAuthenticated` and `qualificationEligible` remain false, and production submission/activation remains disabled. A populated cell receipt is an artifact-integrity boundary, not a WPR pilot or a qualification claim.


## Producer-backed verification boundary

Receipt hashes are integrity checks, not proof that caller-supplied provenance came from the simulator. A producer-backed R557 matrix therefore embeds the complete canonical R419 population contract for every cell. R419 revalidates that contract, checks each source seed against the pinned seed manifest, and deterministically regenerates the source root and population descendant through the injected R557 producer before it marks the manifest producer-backed. Resealing a fabricated seed, controller allocation, or starting-alive count does not create valid producer evidence. Structural legacy manifests remain diagnostic-only and cannot satisfy producer-backed WPR evidence evaluation.
