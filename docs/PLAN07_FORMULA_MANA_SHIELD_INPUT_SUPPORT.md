# Plan 07 — Mana Shield amount-input path support

**Status:** bounded three-path historical field inventory and synthetic helper/adapter contract. This does not establish historical event linkage or numerical parity.

## Scope and pinned evidence

This slice covers exactly:

- `attack_core_used`
- `rate`
- `flat_bonus`

Source: sanitized coverage artifact **16062205698** from workflow run [#47816824681](https://github.com/AEG-1/veyra-model/actions/runs/47816824681), parser v1.0.3, source archive SHA-256 `0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3a3be0053`, manifest SHA-256 `4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72`, coverage report SHA-256 `89bf6f90a07aa06960ae8ab90e6f4644fbf7a4ef6098b712967c7108431812f1`. Only aggregate counts and value-shape classifications are used; no raw values, identities, or event bodies are reproduced.

## Field-level presence and value shape

| Historical formula leaf | Standalone log rows present / 7,016,751 | Present-value state |
|---|---:|---|
| `attack_core_used` | 18,141 | nonzero number: 18,141 |
| `rate` | 18,141 | nonzero number: 18,141 |
| `flat_bonus` | 18,141 | nonzero number: 18,141 |

The three equal marginal counts do **not** prove that these leaves co-occur on the same log rows or represent the same formula invocation. The pinned raw state-parent, turn, match, and miscellaneous families do not report these paths in their field-presence summaries. This review therefore treats the available evidence as standalone-log-only; it does not infer parent-state counts, nested occurrences, actor ownership, a Mana Shield event identity, or a source-to-helper join.

## Current model boundary

`src/core/effects.js` exports a standalone helper:

`manaShieldAmount(coreAttackUsed, rate, flatBonus = 1)`

It requires actual finite nonnegative numeric values for `coreAttackUsed`, `rate`, and the optional `flatBonus` (default remains `1`). Booleans, numeric strings, `null`, omitted/undefined required operands, negatives, NaN, infinities, and non-finite computed results are rejected with `STRATEGY_MANA_SHIELD_INPUT_INVALID` before `activateManaShield()` can mutate the aggregate shield or owned layer. Omitting `flatBonus` or passing `undefined` retains its explicit default of `1`. Valid zero inputs remain supported. It returns:

`coreAttackUsed × rate + flatBonus`

The helper is exported through the headless runtime's `effects` surface. The maintained R246 observation adapter does not map `attack_core_used`, `rate`, or `flat_bonus` into the typed actor/target combat-stat, exchange, or resolution projections. They remain in the complete raw formula observation.

These names are candidate helper-input analogues only. No source-linked event join proves that the historical `attack_core_used` path is the helper's first argument, that `rate` and `flat_bonus` occupy those exact roles, or that the observed historical values are numerically interchangeable with current model inputs. No Engine activation, source/recipient role, shield grant timing, cap, or formula parity is established by path presence.

The existing Mana Collapse R532 synthetic scenario exercises its own skill cost, resource transition, shield-strip and shield-target damage-rider boundaries. It is separate evidence and is not treated as proof that these three historical leaves feed `manaShieldAmount()`.

## Regression evidence and disposition

`tests/mana-shield-input-formula-support.cjs`, registered in `npm run test:smoke`, verifies:

- the current standalone helper's arithmetic/default flat bonus and zero input; strict finite-number validation across all three arguments (including booleans, numeric strings, NaN and infinities); non-finite result rejection on multiplication/addition overflow; and `activateManaShield()` fail-before-mutation checks against the owner aggregate shield, Mana Shield layer, and duration counter;
- all three historical leaves remain in R246 `rawFormula` and `formulaFieldsPresent`;
- none is silently promoted into the typed actor/target combat-stat, exchange, or resolution projections;
- explicit numeric zeroes remain present numeric values;
- a non-attack row retains the paths as generic formula metadata; and
- R246 extraction does not mutate either synthetic payload.

These are Tier 1 synthetic contracts. The helper assertions validate current helper behavior only. The adapter assertions validate historical field preservation only. Together they do not establish historical mapping, event activation, co-occurrence, or source-value parity.

| Evidence layer | Result |
|---|---|
| Historical inventory | **3 / 3 paths observed** in 18,141 standalone log rows each |
| Value shape | **3 numeric paths**, all present values classified nonzero |
| Current helper | **Standalone arithmetic helper tested**; candidate input analogy only |
| R246 preservation | **3 / 3 raw-preserved**; no typed mapping added |
| Historical source linkage / parity | **Unverified** |
| Production behavior | **Unchanged; submission remains locked** |

Production submission and activation remain locked.
