# Current work status

**Direction:** owner-directed rebaseline from Plan 06 to an observability-first successor.  
**Active successor:** [Operating Plan 07](../PLAN.md), owner-directed 2026-12-07.  
**Historical predecessor:** [Plan 06 locked archive](../history/PLAN_06_LOCKED.md), preserved verbatim.  
**Coordination:** [Issue #150](https://github.com/AEG-1/veyra-model/issues/150).

## Active priorities

1. Implement the approved Phase 0/1 discovery: finalize the product surface/charter and current runtime/observability map from the existing client, contributors and read-only evidence.
2. Continue Issue #148 Work Package A only: read-only full historical archive integrity/schema/Parquet preparation. Keep it outside the canonical Engine branch.
3. Reconcile the repository's modeled client adapters with the supplied client and role/perspective reality. Do not describe modeled endpoint code as live-verified.
4. Define one owner-approved vertical slice and one focused implementation work item/branch after the observability inputs are settled.
5. Resolve the adapter review findings in the approved slice: match identity must be response-bound before engine-input/policy; raw cost unknownness must survive UI fallbacks; and a dedicated injected/no-network behavioral suite must cover the actual state → request → outcome/reconciliation path.

## Owner corrections — binding context

### Spectator and skill inventory
The historical sample is predominantly spectator-view. In spectator rows, `me` is the spectator account and participant private inventories are intentionally hidden. Empty spectator `me.skills` is expected; it is not a zero-skill observation or an unsuccessful player inventory fetch. A player-side `me.skills` response describes only that authorized current actor. Do not infer teammate/opponent inventories.

### Autoplay and AI/timeout behavior
A spectator cannot enable autoplay. The attacking-side authorized team leader can set autoplay through the client. Preserve the setting and permission flags with viewer side/role context; do not interpret spectator rows as evidence of player-side permission. The current client already has AI-defense/timeout-cycle detection/handling. Baseline and retain it; autoplay is not a prerequisite for the core decision loop. The attacking-side authorized team leader can set autoplay via the client; a spectator cannot.

### Historical source limitations
The old corpus was used to reconstruct the owner-authored catalogue/rules model and tune R508. It is old and developers subsequently changed mechanics. It supports historical observation and discovery, not current canonical rules or complete legal-action domains. The `skill_book.json` attribution to an `eng_v3dev.js MODEL block` remains a lineage question to resolve, not a fact to overwrite.

## Workstream status

| Work | State | Boundary / next action |
|---|---|---|
| Plan successor | Draft in review | Issue #150; gather remaining contributor input; one successor PR only |
| Historical archive | Active, read-only | Issue #148 WP A; full hash/CRC/parse/schema/Parquet; no source/rule edits |
| Runtime/observability | Review | Compare actual client and repository adapters; map actor/role/state/action response |
| R508 compatibility | Not started in this reset | After the state and corpus baselines are established |
| Minimum vertical slice | Not started | Owner-approved mode + one actor + one bounded action family |
| Mechanics expansion/model work | Paused | Requires verified inputs and approved scope |
| WPR / old Annex A / external comparison | Reassessment | Not automatic product requirements; no fitting or qualification |
| Live action submission/activation | Locked | No code path may bypass current release lock |

## Contributor review findings

- **WerewuIf:** no active implementation branch; confirmed #145/#143 are represented only on #141; the #141 adapter code is modeled rather than live-verified. Reported the current-viewer inventory boundary, aggregate shield/effect limitations, cursor-relative log continuity, role/leader controls and the need for a narrow player-side vertical slice.
- **replithater:** paused #149 and reported that registered smoke does not behaviorally exercise R244/R245/R249; cost fallback collapses absent/null/empty/false to zero; and the action path does not validate every response match-identity field against the requested match before engine-input/policy. These are acceptance requirements for the successor slice.
- **dusk-wolf:** no active implementation branch; confirmed #141/#144/#147/#149/#146 pause state. Independently identified strict UTF-8 receipt-decoding regression in #149's old Plan 06 receipt path; preserve for later reconciliation, do not extend that duplicate integration branch.

## Successor approval and validation

The owner explicitly directed the Plan 07 rebaseline on 2026-12-07. PR #151 carries the active successor and exact-head validation is required after the final status/documentation commit. Previous exact-head workflow #47725374029 passed repository preflight, registered source/data integrity, deterministic builds, output identity/syntax, modular smoke/equivalence and fail-closed release validation. The original monolith suite was skipped because its source is absent from the repository.

## Preserved engineering baseline

- R508 historical cumulative Engine: 12,785,202 bytes; SHA-256 `23560fa07ae659bebecc97913ea730bdb33fae6ba6456aa7d46dad7969d1ec79`.
- 74 registered modular source modules remain on `main`. The browser decision kernel is not by itself a complete userscript/host runtime.
- Existing R509–R545 provider, scheduler and skill-audit work is preserved as historical implementation/evidence. Its previous Tier 1 labels, assumed loadouts and limited sibling proofs are not upgraded by this reset.
- The current modular smoke/build results prove only their tested code paths. Legacy R508 local suite results remain local-only where not replayed by CI.

## PR hygiene / paused Plan 06 work

- #141 remains an open draft against `main`; do not merge it as the governing architecture.
- #145 is merged only into the #141 work branch, not into `main`.
- #144's prior approval/workflow applies only to an earlier head; the newest head is not validated by that evidence.
- #147 and #149 are duplicate Plan 06 consolidation paths; preserve their branches and compare unique changes only if they are needed after the rebaseline.
- #146 (Gate P rollback) is paused.
- Preserve all code, branches and CI history. Do not stack, force-push or create further Plan 06 integration branches.

## Non-claims

No current canonical ruleset is fully authenticated. No full archive CRC/parse or current-client end-to-end acceptance baseline is complete. No Tier 0 roots are admitted. No confirmatory training/calibration or model qualification is authorized. No Plan 06 gate is claimed to pass. Production submission and activation remain disabled.
