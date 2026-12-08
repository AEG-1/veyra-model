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
