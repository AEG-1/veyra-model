# Historical PvP corpus — Work Package A

This read-only converter verifies and converts the pinned historical PvP archive. It does not change the skill catalogue, mechanics kernel, training data, qualification state, or live runtime.

## Pinned input

- File: ezyZip.zip
- SHA-256: 0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053
- Compressed bytes: 502170934
- Declared expanded bytes: 9995754059
- NDJSON shards: 20

The CLI stops on any identity mismatch. Do not override the pinned identity to make a different archive appear to be the original. A future capture must receive its own immutable identity and manifest.

## Run

    python3 -m venv .venv
    . .venv/bin/activate
    python -m pip install -r requirements-historical-pvp.txt
    mkdir -p /shared
    curl --fail --location 'https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip' --output /shared/ezyZip.zip
    test "$(wc -c < /shared/ezyZip.zip)" -eq 502170934
    printf '%s  %s\n' '0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053' '/shared/ezyZip.zip' | sha256sum --check
    python scripts/historical_pvp_corpus/convert.py --archive /shared/ezyZip.zip --output /datasets/veyra-historical-pvp-v1

The output directory must not already exist. The converter hashes the ZIP, reads every member to EOF (checking member CRCs), parses every nonblank NDJSON line, and never extracts archive paths onto disk. It checks the expanded byte count and NDJSON shard count before publishing output.

## Outputs

- Parser/report version: **1.0.3**
- matches.parquet, turns.parquet, logs.parquet, raw.parquet, misc.parquet (Zstandard compression)
- manifest.json (archive/member identities, CRC status, row/family counts, nested schema inventory, versions, timestamp coverage, parser/tool versions, Parquet hashes)
- coverage_report.md (descriptive family, version, timestamp, and per-shard summary)
- malformed_rows.jsonl (line/offset/length/hash/error metadata only; no raw malformed line content)

Every valid Parquet row retains exact source JSON text plus archive SHA-256, shard, 1-based line number, byte offset, and row SHA-256. Nested field-path counts are recorded to depth eight; unknown fields remain in original_json.

The timestamp and version projections also carry an explicit `*_present` flag, JSON type, and canonical JSON value. The first configured candidate path wins by **key presence**, not by whether its value is usable: an explicit null, empty string, false, zero, object, or array blocks fallback to a lower-priority field and remains visible in the row. Normalized timestamps are produced only from supported string values; null, empty, boolean, numeric, non-scalar and missing states retain distinct parse statuses. The manifest aggregates source path/type/state counts. The perspective inventory emits field presence and JSON types plus non-identifying state summaries: explicit null, empty string, false and zero remain distinct, but raw scalar values are not emitted. Side and role strings are retained only when they match the fixed known-enum allowlists; unknown strings are redacted, and unexpected nonzero numeric values are reduced to a generic number state.

Explicitly offset ISO timestamps are normalized to UTC. Timezone-naive strings and numeric timestamps are retained as raw values with unverified status; no timezone or epoch unit is guessed. Version strings are counted independently by family, preserving header/match-summary discrepancies. The manifest also counts viewer/actor perspective flags (spectator, side, autoplay permission, party-leader and related fields) without retaining account identifiers or row samples.

## Family classification

A recognized explicit family discriminator is preferred; high-specificity record-shape checks are fallback. Unclassified records remain in misc and are never dropped. The pinned archive must be run before making population-wide family or schema claims. The synthetic fixtures validate parser mechanics, not the complete archive schema.

## Storage and evidence boundary

The original ZIP is published as the repository's public [dataset release asset](https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip). GitHub release metadata reports the expected 502,170,934-byte size and the pinned SHA-256, but every worker must independently download the bytes, verify both size and full SHA-256 (as in the command above), and retain the original copy until verification succeeds. The raw ZIP and generated Parquet files must stay outside normal Git history; store converted outputs in the approved shared dataset location and publish only manifests, schemas, reports, and hashes to the repository.

The historical archive remains observational evidence. This work package does not promote mechanics, infer complete legal kits, create training labels, open holdouts, qualify a model, or enable live action submission.

## Envelope parsing and field coverage

The historical NDJSON source records use an outer `{d,s}` envelope. The converter classifies source rows from `d` and inspects `d.state` for raw-state rows. It retains the complete outer JSON in `original_json`. Nested `d.state.new_logs[]` observations remain part of the parent source row; they are not emitted as independent source records.

The generated `coverage_report.md` includes **Perspective-stratified field coverage**. Every discovered path is counted once per source row and grouped by family, explicit spectator/player/unknown perspective, safe observed version, and match-mode label. Each context reports per-path present and absent row counts, plus non-identifying value-state counts for the observed JSON types: explicit null; empty, whitespace and nonempty strings; false and true booleans; zero and nonzero numbers; empty and nonempty arrays; and empty and nonempty objects. Array paths may show multiple value states in one row; counts are row-presence counts, not value frequencies. Raw values are never emitted in this table. The report also identifies candidate timestamp, cursor, and source-path presence. Version labels are restricted to a dotted numeric version form (optional `v` prefix); match-mode labels use a finite known-mode allowlist. All unrecognized values are represented by `redacted_or_unrecognized`, never echoed. Dynamic identifier-like object keys are redacted, including suffixed IDs such as `match_123456`, `turn_123456`, `team_123456`, `room_123456`, and `session_123456`; stable schema keys such as `match_id` remain. Unrecognized side/role values are redacted, and unexpected nonzero numeric perspective values are summarized generically. Candidate path presence does not establish timestamp units, cursor continuity, or source semantics.

For independent review, the full workflow artifact contains the Parquet outputs, manifest and report; a separate `veyra-historical-pvp-coverage-review` artifact contains only `coverage_report.md` and `manifest.json` so reviewers can inspect the sanitized evidence without retrieving the 633 MB Parquet bundle. The compact report artifact is still temporary CI staging, not durable dataset publication or Phase 2 acceptance.
