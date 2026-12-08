# R419 cross-population source-root and split manifest

**Status:** source-contract validation for the Stage D simulator WPR pilot; not WPR qualification or a new evaluator.

## Contract

R419 V2 cell-level validation now requires a shared veyra.wpr.v2.cross_population_root_cluster_manifest.v1 artifact spanning all three supported population contracts (engine_vs_defense_ai, engine_plus_game_ai_teammates_vs_defense_ai, engine_vs_engine) in both 1v1 and 5v5 modes.

The manifest is produced from the simulator's deterministic root/seed registry, not inferred from actor IDs, sessions, terminal labels or a caller-selected cluster string. It binds the simulator version, root-generator ID/version and pinned seed-manifest digest; a sourceRootIdentitySha256 for each deterministic source root; one stable clusterId for that root in all six population/mode cells; a population-contract digest for every cell; a population-specific initialStateSha256 per source root and cell; and one common train/model-selection/calibration/final-test split that assigns every and only the declared root clusters exactly once.

The population/mode matrix, source-root registry and complete manifest have canonical digests. The complete manifest digest must also be present in the WPR cell artifact hashes.

## WPR cell binding

validateWprCellEvidenceV2() requires rootClusterManifest and the rootClusterManifest artifact hash. Each final-holdout row must carry its stable source-root digest, population-specific initial-state digest and cluster ID. R419 verifies that the row maps to the selected population/mode cell, that its initial-state digest matches the simulator-produced root manifest, that its cluster is stable across the six cells, that the row belongs to a final-test cluster, and that every source root assigned to final test appears in that cell. The per-cell split digest must equal the shared cross-population split.

The original rollout ingestion already verifies the initial-state snapshot against initialStateSha256. This R419 extension carries the digest, not a duplicate raw snapshot body, into evaluation evidence.

The existing R419 WPR metrics, calibration code, sample floors and separate 1v1/5v5 evaluation cells remain unchanged. The three Stage D axes (decision-policy quality, WPR quality and integrated outcome improvement) remain separately qualified.

## Regression coverage

tests/engine-selfplay-wpr-root-matrix-r419.cjs covers six-cell completeness, stable source-root-to-cluster mapping, distinct population-specific state digests, population-contract matrix digests, full/disjoint split assignment, row/root digest binding, unknown/missing roots and per-cell split divergence. It is registered in npm run test:smoke.

This manifest validation does not reuse historical #272 rows and does not establish WPR predictive quality, action-policy quality or integrated match-outcome improvement.
