# Historical formula-path inventory

This bounded inventory reuses the sanitized coverage artifact from source run 47816824681. It does not reconvert Parquet or inspect raw source values.

- Coverage artifact: 16062205698; source archive SHA-256: 0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053.
- Parser: 1.0.3; validated source archive: 20 members / shards, 7,581,330 valid rows.
- The inventory reconciles 192 named scalar formula paths in combat logs and embedded raw logs.
- Row denominators stay separate: 7,016,751 combat logs; 42,296 raw snapshots, split into 56 player-perspective and 42,240 spectator snapshots.
- 179 named paths appear in the player-perspective raw cohort; all 192 appear in spectator snapshots. This is cohort-level path presence, not owner identity or turn linkage.
- Two array-element markers and one redacted dynamic-key marker are excluded from the 192 scalar-path denominator. Missing occurrence counts for array markers remain unavailable, not zero.
- Ordered lexical buckets and candidate modules are navigation aids only. Every path remains historically unverified and unsupported by this inventory alone.

The runner verifies the pinned artifact ZIP and member digests, source archive identity and CRC receipt, parser/report pins, family denominators, path-set identity, row presence/absence, nested occurrence counts and separate perspective contexts. It emits aggregate JSON with no raw values.

Run the synthetic contract tests with Python unittest discovery for test_historical_pvp_formula_path_crosswalk.py. Regenerate the JSON receipt with summarize_formula_path_crosswalk.py using the existing sanitized coverage ZIP and an output path. The output records all 192 paths, row/occurrence counts, value-state categories, special markers and limitations.

The residual 15-path evidence classification is in [PLAN07_FORMULA_AUXILIARY_OBSERVATION_SUPPORT.md](PLAN07_FORMULA_AUXILIARY_OBSERVATION_SUPPORT.md); it reuses the same pinned sanitized coverage artifact and does not change the 192-path denominator.

This report is a field-presence and candidate-surface inventory, not formula parity, current legality, effect clock semantics, server acceptance, mechanics completion or qualification.
