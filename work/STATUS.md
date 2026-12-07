# Current work status

**Execution reset:** 2026-12-07  
**Authority:** [PLAN.md](../PLAN.md)  
**Model:** three parallel workstreams; no owner-only workflow gates or cross-workstream sequencing.

## Active assignments

| Workstream | Owner | Work |
|---|---|---|
| Parquet family dissection | WerewuIf | [#148](https://github.com/AEG-1/veyra-model/issues/148), [#251](https://github.com/AEG-1/veyra-model/issues/251) |
| Parquet turns analysis | replithater | [#252](https://github.com/AEG-1/veyra-model/issues/252) |
| Parquet raw/misc analysis | dusk-wolf | [#253](https://github.com/AEG-1/veyra-model/issues/253) |
| Credentialed client-source capture | replithater | [#152](https://github.com/AEG-1/veyra-model/issues/152) |
| Parallel bounded Actions jobs | dusk-wolf | [#254](https://github.com/AEG-1/veyra-model/issues/254) |

## Parquet inputs

- Source release asset: `ezyZip.zip`, 502,170,934 bytes, SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053`.
- Existing Parquet artifact: `16062205690`, source run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), 633,949,429 bytes, scheduled to expire 2027-01-06.
- Rows: 7,581,330 total; logs=7,016,751; matches=29,756; turns=492,520; raw=42,296; misc=7.
- Converter v1.0.3 is preserved on `work/plan07-historical-pvp-workpackage-a` at `b517c73391f62faa79464558abb8dbaeb3dc956a`. PR #155 is closed unmerged; no conversion rerun is planned.

## Authenticated source capture

The main-branch workflow already references Actions secrets `DEMONICSCANS_LOGIN_USER` and `DEMONICSCANS_LOGIN_PASSWORD`; the collector requires both. Secret values are never exposed in repository status. The current collector hashes external JavaScript but does not persist its source body; issue #152 adds source retention and standard authenticated lobby/battle inspection. Remove the battle-page opt-in and actor allowlist. Keep one same-origin sign-in POST, then GET/HEAD only; never submit gameplay actions or store session material.

## Run model

Each Parquet family is a separate job with a 15-minute timeout, `max-parallel: 5` and `fail-fast: false`. Each job uploads its own deterministic artifact and can be rerun without restarting other families. Credentialed capture is independent. The existing full conversion is not repeated.

## Evidence and privacy boundary

The canonical automatic Parquet privacy scan [#47885025626](https://github.com/AEG-1/veyra-model/actions/runs/47885025626) completed and emitted sanitized receipt artifact `16092340933`. It reported personal-data-like and identifier/participant-field patterns and emitted no raw values; its automated disposition is blocked. This does not block aggregate-only internal analysis, but raw values and account/player identifiers must not be put in issues, commits, logs or public artifacts. No privacy clearance or public Parquet release is claimed.

## Repository state

- PR #245 is merged.
- PRs #155, #247 and #249 are closed unmerged; their branches/commits remain preserved.
- Work is tracked in issues #148, #152 and #251–#254.
- Keep ordinary protected-main pull-request and required-check rules. They do not serialize the assigned worker tasks.
