# R509 — 12-class action/resource disposition matrix

**Status: PARTIAL DIAGNOSTIC MATRIX — NOT SOURCE VERIFIED.**

This advances the Step 6 action/resource inventory by reconciling frozen-R461 R478 48-profile diagnostics with separate R481 exact-scope overlays. These are not Tier 0 roots.

## Inventory result

| Measure | Result |
|---|---:|
| Classes × modes | 12 × 2 |
| Profiles | 48/48 completed without runner errors |
| Declared class-kit memberships | 87 |
| R478 profiles marked training-eligible by its diagnostic provider | 26 |
| Profiles with one or more unresolved skill/native-action exclusions | 22 |
| Emitted profile actions | 919 |
| Separate Revive probe actions | 3 |
| Distinct emitted skills | 38 |
| Distinct observed skills including Revive probe | 39 |
| R481 normalized rule-scope overlays | 27 |
| Tier 0 roots admitted | 0 |

## Class/resource mapping in the R478 diagnostic

| Class | Resource | Kit memberships |
|---|---|---:|
| Archer | Focus | 8 |
| Assassin | Speed Energy | 7 |
| Berserker | Rage | 9 |
| Cleric | Grace | 6 |
| Grand Mage | Arcane Charge | 8 |
| Hunter | Focus | 4 |
| Inquisitor | Zeal | 10 |
| Mage | Arcane Charge | 4 |
| Magic Knight | Runic Energy | 8 |
| Paladin | Oath | 10 |
| Saint | Grace | 9 |
| Warrior | Rage | 4 |

Every class/mode includes the two synthetic resource values 0 and 100. This does not establish every possible resource value or the full exact source-backed availability matrix.

## Exact-pair overlays that must remain distinct

- Berserker / Blood Pact / Oath / 0: R481 normalized summary reports resolved; Berserker / Blood Pact / Rage / 0 remains unresolved.
- Magic Knight / Arcane Sacrifice / Arcane Charge / 0: normalized summary reports resolved; the Runic Energy pairing remains unresolved.
- Paladin / Judgment Bash / Oath: normalized summary scope is 1v1 at zero and 5v5 at 25, 50, 75 or 100; 5v5 zero and 1v1 100 are unresolved/out-of-scope.
- Sanctified Breach: normalized summary scope emits only for 5v5, zero resource and five living same-side recipients; nonzero resource and four-recipient negative controls do not emit.

R481 overlays come from normalized summaries of R182/R187/R188/R190. The referenced raw primary capture files are not in the dump. No primary-source replay is claimed.

## Remaining blockers

1. Build a general Engine-owned offline self-play inventory/availability provider for arbitrary actors; the existing R385 adapter is current-viewer/`me.skills` scoped.
2. Bind authentic actor/class/role/resource provenance and native R351 scheduler/initiative/current-phase receipts.
3. Vary the required root axes across independent roots: actor/target class and position, roles, HP/maxHP, rule-supported shield layers, statuses/effect queues, resources/tokens and candidate composition.
4. Re-enumerate every legal action sibling at each selected root. Incomplete candidate domains remain quarantined.
5. Recover/replay the raw source materials underlying R481; do not treat normalized summaries as source verification.
6. Re-run every R473 pre-fit acceptance condition and retain disjoint root/seed splits before any model fit.

## Authority and provenance

- LOCKED-05 plan SHA-256: `b44a41e5c1e627e90f72ca3a168365539c3cf1596d5b26642837f18ca2f34e8c`.
- Frozen R461 diagnostic substrate SHA-256: `b9f44aece81240d35e2c02379a3d0fd9cf149ab444e10c26390b7e7e2cd7f04a`.
- R478 input SHA-256: `d69355d37736c8b8520cc33fb305d71f7c3aa78a443ae7676c8330de9daa0a40`.
- R481 input SHA-256: `85f979c8319208622a30418a4a81fa605c16faa2c052de61f259dab910e76afc`.
- Machine-readable summary: `tools/action-matrix/R509_GITHUB_SUMMARY.json`.
- Full matrix package (source inputs, full profile ledger, overlays, builder and self-test): `LOCKED05_R509_ACTION_RESOURCE_MATRIX_PACKAGE.zip`; SHA-256 `3c4298648ea2b2f83b0d43e9c012317a68d935d5ef1fba9a3a58a96463b4d660`.

No training, calibration, promotion, WPR/Strategic Move qualification, Gate Q, Gate P, Gate D or Gate E is authorized by this inventory.