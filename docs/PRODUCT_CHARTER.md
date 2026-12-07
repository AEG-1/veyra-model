# VEYRA product charter — Phase 0 decision record

**DRAFT — OWNER DECISIONS PENDING**

**Status:** INCOMPLETE. This document is a working decision record for Plan 07 Phase 0. It is not an approved product charter, does not choose defaults, and does not authorize implementation outside the active phase.

**Authority:** [Operating Plan 07](../PLAN.md), especially §§0, 3, 4 and Phase 0 in §6. **Decision owner:** repository owner. **Tracking:** [Issue #169](https://github.com/AEG-1/veyra-model/issues/169).

## 1. Owner decisions required

No option below is selected. Record the owner's explicit decision, rationale, evidence and date in this document before Phase 0 can be accepted. Phase 0 also requires explicit product-success outcomes and an owner disposition of the existing R508 and modular/headless baseline.

| Decision | Options to resolve | Current state |
|---|---|---|
| Primary deployment surface | Browser userscript; headless service; offline evaluator; deliberate combination | **OWNER DECISION REQUIRED** |
| Authorized controlled actor | Exact account/identity boundary; side; team/party leadership; turn/current-actor conditions; permitted match context | **OWNER DECISION REQUIRED** |
| Initial supported scope | Modes; classes/rosters; match configuration; first bounded action family; explicit exclusions | **OWNER DECISION REQUIRED** |
| Autonomy | Recommendation-only; assisted/user-confirmed execution; autonomous submission as a separately authorized future capability | **OWNER DECISION REQUIRED** |
| WPR / outcome prediction | Retain only if it improves a real product decision or reporting use case; otherwise defer/out of scope | **OWNER DECISION REQUIRED** |
| Product success outcomes | Define the practical user outcomes and evidence that demonstrate value; prioritize among supported decision correctness, server acceptance, tactical outcomes and other owner-selected outcomes | **OWNER DECISION REQUIRED** |
| R508 / modular disposition | Identify which R508 behaviors remain useful versus historical approximations, and which modular/headless components are development-only versus candidates for a future deployable runtime | **OWNER DECISION REQUIRED** |

### Relevant facts — not product decisions

- The maintained browser decision kernel is a library, not a complete userscript/host runtime. Final deployment composition remains unresolved.
- The exact current PvP client artifact/build is absent from accessible project materials. Repository endpoint and transport adapters are modeled contracts, not source-verified current behavior.
- Owner-confirmed role facts to preserve: a spectator cannot enable autoplay; the authorized attacking-side team leader can set it through the client; current client AI-defense/timeout-cycle handling already exists. Autoplay is not a core decision dependency.
- A player-side `me.skills` field applies only to that authenticated current actor. Spectator `me.skills` does not reveal participant inventories.
- Programmatic live action submission and production activation remain disabled. This charter draft does not change either lock.

## 2. Evidence and authority agreement

The evidence classes and their limits are defined in [Plan 07 §4](../PLAN.md). Contributors must preserve the following distinctions and must not promote one class into another without new evidence:

| Evidence class | Permitted claim | Not established by itself |
|---|---|---|
| Current controlled-actor state | What the authenticated actor's same-response state/inventory returned at decision time | Teammate/opponent private inventory or hidden mechanics |
| Server action outcome | Acceptance/rejection/ambiguity of one exact request; correlated state/logs show observed transition | Exhaustive legality or all consequences |
| Current spectator observation | Public display/roster/log observations with perspective and cursor context | Participant private inventory or spectator authority |
| Historical observational corpus | Historical observed events, versions, field coverage and candidate discrepancies | Current rules, complete class kits, legality or probabilities |
| Engine/model-derived reconstruction | Reproducible behavior of a pinned implementation | Current game truth absent independent corroboration |
| Synthetic assumption / hypothesis | Explicit sensitivity, stress and plumbing experiments | Canonical facts or current runtime truth |
| Current source/rule evidence | Only the behavior explicitly defined by an attributable, versioned source | Server acceptance or unrelated behavior |

For all observations, preserve source/build identity, time, match/turn/actor/side, viewer perspective, cursor/sequence, raw-vs-derived provenance and exact absent/null/empty/zero/false/malformed/stale/not-emitted distinctions.

## 3. Skill catalogue provenance — Phase 0 reconciliation

This section records what repository inspection establishes and what it does not.

**Current artifact:** `data/skill_book.json`; registered SHA-256 `48b8a6618849968123595abecdefb4fafa418ac9d019f4f4ea39c6705aefaf74` (5,726 bytes in the source registry). It contains 43 named skill definitions, 12 class-kit lists and 87 class-skill membership cells.

**Artifact's own provenance note:** skill definitions are attributed to an `eng_v3dev.js MODEL` block. The catalogue annotation labels Revive class-kit membership for Cleric, Saint and Inquisitor as capture-audited in Research.23 parts 2–6; other class-kit memberships are labeled reference data unless separately audited. The referenced Research.23 capture/audit artifacts are not present in the tracked repository or accessible file inventory for this review, so the underlying captures and audit result were **not independently verified** here. Preserve this strictly as a catalogue annotation, not as independently inspected evidence.

**Owner provenance to preserve:** the owner describes the catalogue/rules model as reconstructed from historical game logs. The bounded corpus sample records all 43 current names in `logs.details.skill.name`; that is historical observed presence, not proof of source origin, complete kit membership, legality or current availability.

**Repository trace:** the JSON file first appears as a newly added single-file blob in import commit `7e57c30e9339b4099eb5196e2c9cf06db0979b61`. The current main tree and accessible file history do not contain `eng_v3dev.js`, its MODEL block, an original source hash or a source locator. Therefore the metadata attribution is recorded but not independently verified. The two provenance statements are not mutually exclusive, and this repository evidence is insufficient to say which data fields came from the model block versus log reconstruction.

**Owner evidence still required:** provide the exact original `eng_v3dev.js` artifact/version/hash or authoritative locator, and identify which fields in `skill_book.json` were imported from that MODEL block versus reconstructed/validated from logs. Do not change catalogue values, class-kit labels or evidence grades to make the stories appear consistent. The 3 capture-audited Revive memberships and 84 reference-only cells remain as currently annotated.

## 4. Explicit non-goals until reauthorized by Plan 07

This record does not authorize Phase 1 source implementation, Phase 2 corpus conversion, vertical-slice implementation, mechanics/catalogue promotion, root/cohort generation, training/calibration, protected holdout access, qualification, programmatic live action submission or production activation. Those remain gated by Plan 07 and the explicit owner decisions above.

## 5. Acceptance record

Phase 0 remains **INCOMPLETE** until the owner has:

1. Made all five §3 product-surface decisions explicit (or explicitly deferred individual items).\n2. Confirmed product success outcomes and the R508/modular baseline disposition, or explicitly deferred individual items.
3. Approved the evidence/authority terminology and contributor agreement.
4. Reconciled the skill-book provenance with the attributable original source or explicitly recorded the remaining source-lineage limit.
5. Approved this charter and had the accepted version linked from [Plan 07](../PLAN.md).

| Item | State |
|---|---|
| Deployment surface | Pending |
| Authorized actor / permission boundary | Pending |
| Initial scope | Pending |
| Autonomy level | Pending |
| WPR value | Pending |\n| Product success outcomes | Pending |\n| R508 / modular disposition | Pending |
| Evidence/authority agreement | Drafted; owner approval pending |
| Skill-book source lineage | Repository trace complete; original source evidence pending |
| Owner charter approval | Pending |
