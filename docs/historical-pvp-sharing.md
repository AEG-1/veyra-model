# Historical PvP dataset distribution

## Decision

Distribute accepted Parquet outputs as assets of a dedicated, public GitHub Release in this repository. Keep the existing dataset release for the immutable source ZIP; publish converted data under a separate versioned tag such as historical-pvp-v1.

This is for the whole contributor set, not a ChatGPT-only transfer path. Workers need only public GitHub access and Python/PyArrow. Do not put the ZIP or Parquet outputs in normal Git history, Git LFS, a private workspace, or a user-specific cloud drive.

GitHub Releases currently permit up to 1,000 assets per release, each under 2 GiB, with no aggregate release-size or bandwidth quota. This makes a set of small independently downloadable Parquet parts a better fit than a single large Actions artifact. See [GitHub release storage and bandwidth quotas](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases).

## Physical layout

The release contains:

- One or more valid Parquet files for each family: matches, turns, logs, raw, misc.
- Each part is capped at 400 MiB, below the current connector transfer ceiling with room for headroom.
- Part boundaries are Parquet row-group boundaries. These are complete Parquet files, not arbitrary byte ranges; each can be inspected/read independently.
- A distribution manifest maps each family and part to row counts, byte size, SHA-256, source archive identity, parser identity and the originating workflow run.
- The parser manifest, perspective-aware coverage report, malformed-row metadata, README and SHA256SUMS accompany the Parquet parts.
- The downloader verifies each asset's byte size and SHA-256 before making the output directory available.

The original immutable archive remains at the dataset release URL:
https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip

## Publication safety

The publication workflow is manual only. It requires the full-corpus workflow run ID and a typed WP-A-ACCEPTED acknowledgement. Before creating a release it checks:

1. The source workflow run succeeded and came from the accountable historical-corpus parser branch or merged main.
2. The source archive hash is the pinned 64-character SHA-256 and all ZIP members have CRC receipts.
3. All 20 NDJSON shards are represented and family counts sum to the full valid-row count.
4. Match, turn, log and raw families are populated. The current all-misc diagnostic is rejected.
5. Version/build and parsed UTC timestamp coverage are present.
6. The report includes spectator/player/unknown perspective-stratified field coverage, family/version/match-mode context, and timestamp/cursor/source-path coverage.
7. Each source Parquet, report and malformed-row receipt matches the manifest's byte counts and hashes.
8. Partitioning preserves row count, row_sha256 identity and row order, and rechecks Zstandard compression.

The workflow refuses to overwrite an existing release tag. Use a new dataset version tag for a new accepted publication. The current diagnostic output is not eligible: it has all rows in misc and will fail the publication checks.

## Contributor download

After an accepted release has been published:

~~~bash
python -m pip install pyarrow==18.1.0
python scripts/historical_pvp_corpus/download_release.py \
  --tag historical-pvp-v1 \
  --output ./veyra-historical-pvp
~~~

No external cloud account or repository write permission is required. Each family is a Parquet dataset directory, so for example:

~~~python
import pyarrow.dataset as ds
matches = ds.dataset("./veyra-historical-pvp/parquet/matches", format="parquet")
logs = ds.dataset("./veyra-historical-pvp/parquet/logs", format="parquet")
~~~

The downloader verifies the manifest and every asset before returning successfully. The local metadata directory contains the original parser manifest, coverage report, malformed-row metadata and SHA256SUMS.

## Why not the alternatives

- **Commit Parquet to Git:** bloats clone history for every worker and makes corrections expensive. Explicitly out of scope.
- **Git LFS:** stores pointers in Git and meters shared storage/bandwidth against the owner. The currently published GitHub Free allowance is 10 GiB each for storage and bandwidth; repeated dataset versions and worker downloads can consume that quickly. See [Git LFS billing](https://docs.github.com/en/billing/concepts/product-billing/git-lfs).
- **Actions artifacts as the shared dataset:** useful as short-lived pipeline handoff, not durable worker distribution. Artifacts expire and plan storage allowances are limited; the current diagnostic artifact already exceeds 500 MiB. See [GitHub Actions limits](https://docs.github.com/en/actions/reference/limits).
- **One large artifact download:** it is harder for a worker or tool with a per-file transfer cap to retrieve. Multiple small valid Parquet assets are resumable, inspectable and independently verifiable.
- **Arbitrary binary chunking:** unacceptable for Parquet; byte fragments are not valid Parquet files. This packager splits at row-group boundaries and writes each part as a complete Parquet file.

## Scope boundary

This is only durable distribution plumbing for Plan 07 Work Package A. Historical observations remain historical, perspective-bound evidence. This does not authorize catalogue changes, mechanic promotion, training, calibration, holdout access, qualification, live submission or production activation.
