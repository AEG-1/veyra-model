#!/usr/bin/env python3
from __future__ import annotations
import argparse, json, math, sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable
try:
    from .audit_raw_privacy import PINNED_ARCHIVE_SHA256, PINNED_MANIFEST_SHA256, PINNED_SOURCE_HEAD_SHA, PINNED_SOURCE_RUN_ID, sha256_file
except ImportError:
    from audit_raw_privacy import PINNED_ARCHIVE_SHA256, PINNED_MANIFEST_SHA256, PINNED_SOURCE_HEAD_SHA, PINNED_SOURCE_RUN_ID, sha256_file

SCHEMA = "veyra.historical_pvp_turns_same_row_control.v2"
FAMILY = "turns"
EXPECTED_ROWS = 492_520
ORIGINAL_JSON_COLUMN = "original_json"
ALLOWED_SIDES = frozenset(("ally", "enemy"))
MALFORMED_CONSTANT = object()

TUPLE_FIELDS = (
    "myTurn",
    "meAlive",
    "turnKey",
    "turnSide",
    "turnSlot",
    "secondsLeft",
    "meSkills",
    "units",
    "turnKeyRoster",
    "turnSideRoster",
    "turnSlotRoster",
)

class TurnsCrossTabError(ValueError):
    pass

def _parse_constant(_value: str) -> object:
    return MALFORMED_CONSTANT

def _own(mapping: Any, key: str) -> tuple[bool, Any]:
    return (True, mapping[key]) if isinstance(mapping, dict) and key in mapping else (False, None)

def _path(record: dict[str, Any], dotted: str) -> tuple[bool, Any]:
    current: Any = record
    for part in dotted.split("."):
        present, current = _own(current, part)
        if not present:
            return False, None
    return True, current

def _number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)

def _finite(value: Any) -> bool:
    return _number(value) and not (isinstance(value, float) and not math.isfinite(value))

def _boolean_state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if value is True: return "boolean_true"
    if value is False: return "boolean_false"
    return "malformed_type"

def _string_state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if not isinstance(value, str): return "malformed_type"
    return "empty_string" if not value.strip() else "nonempty_string"

def _number_state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if not _number(value): return "malformed_type"
    if isinstance(value, float) and not math.isfinite(value): return "malformed_number"
    if value == 0: return "number_zero"
    return "number_positive" if value > 0 else "number_negative"

def _array_state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if not isinstance(value, list): return "malformed_type"
    return "empty_array" if not value else "nonempty_array"

def _side_state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if not isinstance(value, str): return "malformed_type"
    if not value.strip(): return "empty"
    return value if value in ALLOWED_SIDES else "other"

def _bucket(count: int) -> str:
    if count == 0: return "zero"
    if count == 1: return "one"
    if count <= 5: return "two_to_five"
    if count <= 10: return "six_to_ten"
    return "over_ten"

def _private_token(present: bool, value: Any) -> str | None:
    if not present or value is None or isinstance(value, bool): return None
    if isinstance(value, str): return "s:" + value if value.strip() else None
    if _finite(value): return "n:" + repr(value)
    return None


def _row_observation(record: dict[str, Any]) -> dict[str, Any]:
    d_present, d = _own(record, "d")
    if not d_present or not isinstance(d, dict):
        raise TurnsCrossTabError("turn record has no object payload")

    my_p, my_v = _path(record, "d.myTurn")
    alive_p, alive_v = _path(record, "d.me.alive")
    key_p, key_v = _path(record, "d.turn.key")
    side_p, side_v = _path(record, "d.turn.side")
    slot_p, slot_v = _path(record, "d.turn.slot")
    seconds_p, seconds_v = _path(record, "d.turn.secondsLeft")
    skills_p, skills_v = _path(record, "d.me.skills")
    units_p, units_v = _path(record, "d.units")
    match_p, match_v = _path(record, "d.matchId")
    turn_no_p, turn_no_v = _path(record, "d.turnNo")

    my_state = _boolean_state(my_p, my_v)
    alive_state = _boolean_state(alive_p, alive_v)
    key_state = _string_state(key_p, key_v)
    side_state = _side_state(side_p, side_v)
    slot_state = _number_state(slot_p, slot_v)
    seconds_state = _number_state(seconds_p, seconds_v)
    skills_state = _array_state(skills_p, skills_v)
    units_state = _array_state(units_p, units_v)

    match_token = _private_token(match_p, match_v)
    turn_no_token = _private_token(turn_no_p, turn_no_v) if _finite(turn_no_v) else None
    turn_key_value = key_v if key_p and isinstance(key_v, str) and key_v.strip() else None

    roster_key_counts: Counter[str] = Counter()
    unit_side_counts: Counter[str] = Counter()
    unit_occurrences = 0
    malformed_unit_items = 0
    if units_state == "nonempty_array":
        for unit in units_v:
            unit_occurrences += 1
            if not isinstance(unit, dict):
                malformed_unit_items += 1
                unit_side_counts["malformed_item"] += 1
                continue
            unit_key_p, unit_key_v = _own(unit, "key")
            if unit_key_p and isinstance(unit_key_v, str) and unit_key_v.strip():
                roster_key_counts[unit_key_v] += 1
            unit_side_p, unit_side_v = _own(unit, "side")
            unit_side_counts[_side_state(unit_side_p, unit_side_v)] += 1

    matched_unit = None
    if turn_key_value is None:
        roster_status = "turn_key_unavailable"
    elif units_state == "missing":
        roster_status = "units_missing"
    elif units_state == "null":
        roster_status = "units_null"
    elif units_state == "malformed_type":
        roster_status = "units_malformed"
    else:
        count = roster_key_counts.get(turn_key_value, 0)
        if count == 0:
            roster_status = "no_roster_key_match"
        elif count > 1:
            roster_status = "duplicate_roster_key_match"
        else:
            roster_status = "matched_unique"
            matched_unit = next(
                unit for unit in units_v
                if isinstance(unit, dict) and unit.get("key") == turn_key_value
            )

    if matched_unit is None:
        side_match = "not_assessed"
        slot_match = "not_assessed"
    else:
        unit_side_p, unit_side_v = _own(matched_unit, "side")
        unit_side = _side_state(unit_side_p, unit_side_v)
        if side_state in ALLOWED_SIDES and unit_side in ALLOWED_SIDES:
            side_match = "same_side" if side_state == unit_side else "side_mismatch"
        else:
            side_match = "side_unknown"

        unit_slot_p, unit_slot_v = _own(matched_unit, "slot")
        if slot_p and _finite(slot_v):
            if unit_slot_p and _finite(unit_slot_v):
                slot_match = "same_slot" if slot_v == unit_slot_v else "slot_mismatch"
            else:
                slot_match = "slot_unknown"
        else:
            slot_match = "slot_unknown"

    unit_sides = {
        "ally": unit_side_counts["ally"],
        "enemy": unit_side_counts["enemy"],
        "other_or_malformed": sum(
            count for side, count in unit_side_counts.items()
            if side not in ("ally", "enemy")
        ),
    }
    return {
        "tuple": (
            my_state, alive_state, key_state, side_state, slot_state,
            seconds_state, skills_state, units_state, roster_status,
            side_match, slot_match,
        ),
        "marginals": {
            "myTurn": my_state,
            "meAlive": alive_state,
            "turnKey": key_state,
            "turnSide": side_state,
            "turnSlot": slot_state,
            "secondsLeft": seconds_state,
            "meSkills": skills_state,
            "units": units_state,
        },
        "match_token": match_token,
        "turn_key_value": turn_key_value,
        "turn_no_token": turn_no_token,
        "unit_occurrences": unit_occurrences,
        "malformed_unit_items": malformed_unit_items,
        "unit_side_counts": unit_sides,
        "roster_status": roster_status,
        "side_match": side_match,
        "slot_match": slot_match,
    }


def summarize_turn_records(
    records: Iterable[dict[str, Any]],
    *,
    expected_rows: int = EXPECTED_ROWS,
) -> dict[str, Any]:
    if not isinstance(expected_rows, int) or expected_rows < 0:
        raise TurnsCrossTabError("expected turns row count is invalid")

    rows = 0
    marginals: dict[str, Counter[str]] = defaultdict(Counter)
    tuple_counts: Counter[tuple[str, ...]] = Counter()
    roster_status_counts: Counter[str] = Counter()
    side_match_counts: Counter[str] = Counter()
    slot_match_counts: Counter[str] = Counter()
    my_turn_roster_counts: Counter[tuple[str, str]] = Counter()
    side_buckets: dict[str, Counter[str]] = {
        side: Counter() for side in ("ally", "enemy", "other_or_malformed")
    }
    unit_occurrences = 0
    malformed_unit_items = 0

    match_rows: Counter[str] = Counter()
    match_turn_key_values_by_match: dict[str, set[str]] = defaultdict(set)
    match_turn_key_rows: Counter[tuple[str, str, str]] = Counter()
    match_turn_key_values_by_turn: dict[tuple[str, str], set[str]] = defaultdict(set)
    turn_key_values: set[str] = set()

    for record in records:
        if not isinstance(record, dict):
            raise TurnsCrossTabError("decoded turns row is not an object")
        observed = _row_observation(record)
        rows += 1
        for field, state in observed["marginals"].items():
            marginals[field][state] += 1
        tuple_counts[observed["tuple"]] += 1
        roster_status_counts[observed["roster_status"]] += 1
        side_match_counts[observed["side_match"]] += 1
        slot_match_counts[observed["slot_match"]] += 1
        my_turn_roster_counts[
            (observed["marginals"]["myTurn"], observed["roster_status"])
        ] += 1
        unit_occurrences += observed["unit_occurrences"]
        malformed_unit_items += observed["malformed_unit_items"]
        for side, count in observed["unit_side_counts"].items():
            side_buckets[side][_bucket(count)] += 1

        match_token = observed["match_token"]
        turn_key_value = observed["turn_key_value"]
        turn_no_token = observed["turn_no_token"]
        if match_token is not None:
            match_rows[match_token] += 1
            if turn_key_value is not None:
                match_turn_key_values_by_match[match_token].add(turn_key_value)
                turn_key_values.add(turn_key_value)
                if turn_no_token is not None:
                    match_turn_key_rows[
                        (match_token, turn_no_token, turn_key_value)
                    ] += 1
                    match_turn_key_values_by_turn[(match_token, turn_no_token)].add(turn_key_value)

    if rows != expected_rows:
        raise TurnsCrossTabError("turns family row count differs from pinned denominator")
    for states in marginals.values():
        if sum(states.values()) != rows:
            raise TurnsCrossTabError("turns marginal state counts do not reconcile")
    if sum(tuple_counts.values()) != rows:
        raise TurnsCrossTabError("turns tuple cells do not reconcile")
    for grouping in (
        roster_status_counts, side_match_counts, slot_match_counts,
    ):
        if sum(grouping.values()) != rows:
            raise TurnsCrossTabError("turn/roster state counts do not reconcile")
    if sum(my_turn_roster_counts.values()) != rows:
        raise TurnsCrossTabError("myTurn and roster lookup counts do not reconcile")
    for counts in side_buckets.values():
        if sum(counts.values()) != rows:
            raise TurnsCrossTabError("unit side count buckets do not reconcile")

    tuple_cells = [
        {"states": dict(zip(TUPLE_FIELDS, key)), "rows": int(count)}
        for key, count in sorted(tuple_counts.items(), key=lambda item: (-item[1], item[0]))
    ]
    rows_per_match: Counter[str] = Counter()
    for count in match_rows.values():
        rows_per_match[_bucket(count)] += 1
    turn_key_values_per_match: Counter[str] = Counter()
    for actors in match_turn_key_values_by_match.values():
        turn_key_values_per_match[_bucket(len(actors))] += 1

    duplicate_groups = [count for count in match_turn_key_rows.values() if count > 1]
    multi_turn_key_groups = sum(
        1 for actors in match_turn_key_values_by_turn.values() if len(actors) > 1
    )
    multi_turn_key_matches = sum(
        1 for actors in match_turn_key_values_by_match.values() if len(actors) > 1
    )

    return {
        "rows": rows,
        "tuple_field_order": list(TUPLE_FIELDS),
        "tuple_cell_count": len(tuple_cells),
        "tuple_cells": tuple_cells,
        "field_state_counts": {
            field: {
                "row_denominator": rows,
                "rows_present": rows - states["missing"],
                "rows_absent": states["missing"],
                "states": {key: int(value) for key, value in sorted(states.items())},
            }
            for field, states in sorted(marginals.items())
        },
        "same_row_turn_roster_binding": {
            "rows_by_turn_key_roster_status": {
                key: int(value) for key, value in sorted(roster_status_counts.items())
            },
            "rows_by_turn_side_vs_matched_roster_side": {
                key: int(value) for key, value in sorted(side_match_counts.items())
            },
            "rows_by_turn_slot_vs_matched_roster_slot": {
                key: int(value) for key, value in sorted(slot_match_counts.items())
            },
            "my_turn_by_roster_status": [
                {"my_turn": my_turn, "roster_status": status, "rows": int(count)}
                for (my_turn, status), count in sorted(my_turn_roster_counts.items())
            ],
            "unit_item_occurrences": int(unit_occurrences),
            "malformed_unit_items": int(malformed_unit_items),
            "unit_side_count_buckets_per_turn_row": {
                side: {key: int(value) for key, value in sorted(counts.items())}
                for side, counts in sorted(side_buckets.items())
            },
        },
        "match_turn_key_value_cardinality": {
            "rows_with_valid_match_key": int(sum(match_rows.values())),
            "distinct_match_keys": len(match_rows),
            "rows_without_valid_match_key": rows - int(sum(match_rows.values())),
            "rows_per_match_bucket_counts": {
                key: int(value) for key, value in sorted(rows_per_match.items())
            },
            "distinct_turn_key_values_across_corpus": len(turn_key_values),
            "matches_with_multiple_distinct_turn_key_values": int(multi_turn_key_matches),
            "rows_with_match_turn_number_and_turn_key": int(sum(match_turn_key_rows.values())),
            "distinct_match_turn_number_turn_key_tuples": len(match_turn_key_rows),
            "duplicate_match_turn_number_turn_key_tuple_groups": len(duplicate_groups),
            "duplicate_rows_beyond_first_in_match_turn_number_turn_key_tuples": int(
                sum(count - 1 for count in duplicate_groups)
            ),
            "match_turn_number_groups_with_multiple_turn_key_values": int(multi_turn_key_groups),
            "distinct_turn_key_values_per_match_bucket_counts": {
                key: int(value) for key, value in sorted(turn_key_values_per_match.items())
            },
        },
        "scope": {
            "perspective": "unknown_for_all_turn_rows",
            "timestamp_path": "d.t",
            "timestamp_unit_epoch_timezone_order": "unverified_not_used",
            "cursor_candidate_paths": [],
            "cursor_semantics": "not_established",
            "match_turn_key_values_transient_only": True,
            "raw_values_emitted": False,
            "identifiers_or_names_emitted": False,
            "unit_side_values": "ally_enemy_other_or_malformed_only",
        },
        "limitations": [
            "This is a same-row historical turn/roster cross-tab, not authenticated current-client or server-permission evidence.",
            "The turns family perspective is unknown; myTurn is not treated as the controlled account's turn.",
            "Match identifiers and literal turn-key string values are transient in-memory grouping keys only; values and hashes are never emitted.",
            "Turn-key/roster co-occurrence does not prove authenticated actor identity, request authority or server acceptance. A separate exact-typed turns/raw matchId group receipt is not a row-level, actor-level or chronology join.",
            "The exact semantics of turnNo, slot, secondsLeft, myTurn and numeric d.t remain unverified; no timestamp ordering or cursor protocol is inferred.",
            "Side values outside the allowlisted ally/enemy enum are collapsed to other.",
            "This report does not fit WPR, create holdout assignments, or change the existing not-fit WPR disposition.",
        ],
    }


def _read_manifest(source_dir: Path) -> tuple[dict[str, Any], str]:
    path = Path(source_dir) / "manifest.json"
    if not path.is_file():
        raise TurnsCrossTabError("pinned artifact is missing manifest.json")
    digest = sha256_file(path)
    if digest != PINNED_MANIFEST_SHA256:
        raise TurnsCrossTabError("pinned manifest identity mismatch")
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise TurnsCrossTabError("pinned manifest is not valid UTF-8 JSON") from error
    if manifest.get("archive", {}).get("sha256") != PINNED_ARCHIVE_SHA256:
        raise TurnsCrossTabError("pinned source archive identity mismatch")
    return manifest, digest


def _iter_turn_records(parquet_path: Path):
    try:
        import pyarrow as pa
        import pyarrow.parquet as pq
    except ImportError as error:
        raise TurnsCrossTabError("pyarrow==18.1.0 is required for the pinned Parquet read") from error
    parquet = pq.ParquetFile(parquet_path)
    if parquet.metadata.num_rows != EXPECTED_ROWS:
        raise TurnsCrossTabError("turns Parquet metadata row count differs from pinned denominator")
    if ORIGINAL_JSON_COLUMN not in parquet.schema_arrow.names:
        raise TurnsCrossTabError("turns Parquet original_json column is missing")
    if not pa.types.is_string(parquet.schema_arrow.field(ORIGINAL_JSON_COLUMN).type):
        raise TurnsCrossTabError("turns Parquet original_json column is not a string")
    rows = 0
    for batch in parquet.iter_batches(batch_size=8192, columns=[ORIGINAL_JSON_COLUMN]):
        for raw_json in batch.column(0).to_pylist():
            if not isinstance(raw_json, str):
                raise TurnsCrossTabError("turns original_json contains a non-string value")
            try:
                record = json.loads(raw_json, parse_constant=_parse_constant)
            except json.JSONDecodeError as error:
                raise TurnsCrossTabError("turns original_json contains malformed JSON") from error
            if not isinstance(record, dict):
                raise TurnsCrossTabError("turns original_json root is not an object")
            rows += 1
            yield record
    if rows != EXPECTED_ROWS:
        raise TurnsCrossTabError("turns Parquet iterator row count differs from pinned denominator")


def build_report(artifact_dir: Path) -> dict[str, Any]:
    source_dir = Path(artifact_dir)
    manifest, manifest_sha256 = _read_manifest(source_dir)
    parquet_meta = manifest.get("parquet", {})
    family_counts = manifest.get("totals", {}).get("family_counts", {})
    descriptor = parquet_meta.get(FAMILY) if isinstance(parquet_meta, dict) else None
    if not isinstance(descriptor, dict):
        raise TurnsCrossTabError("pinned turns Parquet descriptor is missing")
    if family_counts.get(FAMILY) != EXPECTED_ROWS or descriptor.get("rows") != EXPECTED_ROWS:
        raise TurnsCrossTabError("pinned turns family row count mismatch")
    file_name = descriptor.get("path")
    if not isinstance(file_name, str) or Path(file_name).name != file_name:
        raise TurnsCrossTabError("pinned turns Parquet path is invalid")
    path = source_dir / file_name
    if not path.is_file():
        raise TurnsCrossTabError("pinned turns Parquet file is missing")
    actual_bytes = path.stat().st_size
    actual_sha256 = sha256_file(path)
    if actual_bytes != descriptor.get("bytes") or actual_sha256 != descriptor.get("sha256"):
        raise TurnsCrossTabError("pinned turns Parquet size/SHA mismatch")

    turns = summarize_turn_records(_iter_turn_records(path), expected_rows=EXPECTED_ROWS)
    return {
        "schema": SCHEMA,
        "source": {
            "workflow_run_id": PINNED_SOURCE_RUN_ID,
            "source_head_sha": PINNED_SOURCE_HEAD_SHA,
            "source_archive_sha256": PINNED_ARCHIVE_SHA256,
            "parser_manifest_sha256": manifest_sha256,
            "turns_file": {
                "rows": EXPECTED_ROWS,
                "bytes": actual_bytes,
                "sha256": actual_sha256,
            },
            "analysis_code_sha256": sha256_file(Path(__file__)),
        },
        "turns": turns,
    }


def render_markdown(report: dict[str, Any]) -> str:
    source = report["source"]
    turns = report["turns"]
    binding = turns["same_row_turn_roster_binding"]
    lines = [
        "# Pinned same-row turns and roster control cross-tab",
        "",
        "Aggregate-only historical analysis. The turns-family perspective is unknown; no identifiers or source values are emitted.",
        "",
        f"- Source run: {source['workflow_run_id']}",
        f"- Source archive SHA-256: {source['source_archive_sha256']}",
        f"- Parser manifest SHA-256: {source['parser_manifest_sha256']}",
        f"- Turns rows: {turns['rows']:,}",
        f"- Sanitized state tuples: {turns['tuple_cell_count']:,}",
        "",
        "## Same-row turn/roster binding",
        "",
        "| Check | Rows |",
        "|---|---:|",
    ]
    for section in (
        "rows_by_turn_key_roster_status",
        "rows_by_turn_side_vs_matched_roster_side",
        "rows_by_turn_slot_vs_matched_roster_slot",
    ):
        for key, count in binding[section].items():
            lines.append(f"| {section}.{key} | {count:,} |")
    lines.extend([
        "",
        "## myTurn by same-row roster lookup",
        "",
        "| myTurn state | Roster lookup state | Rows |",
        "|---|---|---:|",
    ])
    for cell in binding["my_turn_by_roster_status"]:
        lines.append(f"| {cell['my_turn']} | {cell['roster_status']} | {cell['rows']:,} |")
    lines.extend([
        "",
        "## Same-row state tuples",
        "",
        "| myTurn | me.alive | turn.key | turn.side | turn.slot | secondsLeft | me.skills | units | roster | side | slot | Rows |",
        "|---|---|---|---|---|---|---|---|---|---|---|---:|",
    ])
    for cell in turns["tuple_cells"]:
        values = [cell["states"][field] for field in TUPLE_FIELDS]
        lines.append("| " + " | ".join(values) + f" | {cell['rows']:,} |")
    lines.extend([
        "",
        "## Transient match/turn-key value grouping",
        "",
        "| Aggregate | Count |",
        "|---|---:|",
    ])
    cardinality = turns["match_turn_key_value_cardinality"]
    for key in (
        "rows_with_valid_match_key",
        "distinct_match_keys",
        "rows_without_valid_match_key",
        "distinct_turn_key_values_across_corpus",
        "matches_with_multiple_distinct_turn_key_values",
        "rows_with_match_turn_number_and_turn_key",
        "distinct_match_turn_number_turn_key_tuples",
        "duplicate_match_turn_number_turn_key_tuple_groups",
        "duplicate_rows_beyond_first_in_match_turn_number_turn_key_tuples",
        "match_turn_number_groups_with_multiple_turn_key_values",
    ):
        lines.append(f"| {key} | {cardinality[key]:,} |")
    lines.extend(["", "## Interpretation limits", ""])
    lines.extend(f"- {item}" for item in turns["limitations"])
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--markdown", required=True, type=Path)
    args = parser.parse_args()
    try:
        report = build_report(args.artifact_dir)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.markdown.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        args.markdown.write_text(render_markdown(report) + "\n", encoding="utf-8")
    except (TurnsCrossTabError, OSError) as error:
        print(f"Turns cross-tab failed: {error}", file=sys.stderr)
        return 1
    print(
        "Analyzed pinned turns family: "
        f"{report['turns']['rows']:,} rows; "
        f"{report['turns']['tuple_cell_count']:,} sanitized state tuples; aggregate-only."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
