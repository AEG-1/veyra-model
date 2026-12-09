#!/usr/bin/env python3
"""Aggregate-only turnNo / secondsLeft adjacency census in pinned Parquet row order.

Match IDs are transient grouping keys. No raw values, identifiers, hashes or row
sequences are emitted. This report characterizes storage order, not chronology.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter
from pathlib import Path
from typing import Any, Iterable

try:
    from .audit_raw_privacy import (
        PINNED_ARCHIVE_SHA256,
        PINNED_MANIFEST_SHA256,
        PINNED_SOURCE_HEAD_SHA,
        PINNED_SOURCE_RUN_ID,
        sha256_file,
    )
except ImportError:
    from audit_raw_privacy import (
        PINNED_ARCHIVE_SHA256,
        PINNED_MANIFEST_SHA256,
        PINNED_SOURCE_HEAD_SHA,
        PINNED_SOURCE_RUN_ID,
        sha256_file,
    )

SCHEMA = "veyra.historical_pvp_turn_source_row_progression.v1"
FAMILY = "turns"
EXPECTED_ROWS = 492_520
ORIGINAL_JSON_COLUMN = "original_json"
TURN_TRANSITIONS = (
    "not_both_finite_numbers",
    "same_finite_number",
    "increase_by_one",
    "increase_by_more_than_one",
    "increase_fractional",
    "decrease_by_one",
    "decrease_by_more_than_one",
    "decrease_fractional",
)
SECONDS_TRANSITIONS = (
    "not_both_finite_numbers",
    "decrease",
    "unchanged",
    "increase",
)
MATCH_ID_STATES = (
    "missing", "null", "empty_string", "nonempty_string", "malformed_type",
)
NUMBER_STATES = (
    "missing", "null", "malformed_type", "malformed_number",
    "number_zero", "number_negative_integer", "number_negative_fractional",
    "number_positive_integer", "number_positive_fractional",
)
MALFORMED_CONSTANT = object()


class TurnChronologyError(ValueError):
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


def _finite_number(value: Any) -> bool:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return not isinstance(value, float) or math.isfinite(value)


def _is_integral(value: int | float) -> bool:
    return isinstance(value, int) or value.is_integer()


def _number_state(present: bool, value: Any) -> str:
    if not present:
        return "missing"
    if value is None:
        return "null"
    if value is MALFORMED_CONSTANT:
        return "malformed_number"
    if not _finite_number(value):
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return "malformed_type"
        return "malformed_number"
    if value == 0:
        return "number_zero"
    sign = "negative" if value < 0 else "positive"
    precision = "integer" if _is_integral(value) else "fractional"
    return f"number_{sign}_{precision}"


def _match_id_state(present: bool, value: Any) -> str:
    if not present:
        return "missing"
    if value is None:
        return "null"
    if not isinstance(value, str):
        return "malformed_type"
    return "nonempty_string" if value.strip() else "empty_string"


def _turn_transition(previous: int | float | None, current: int | float | None) -> str:
    if previous is None or current is None:
        return "not_both_finite_numbers"
    if current == previous:
        return "same_finite_number"
    integral = _is_integral(previous) and _is_integral(current)
    if current > previous:
        if integral:
            return "increase_by_one" if current == previous + 1 else "increase_by_more_than_one"
        return "increase_fractional"
    if integral:
        return "decrease_by_one" if current == previous - 1 else "decrease_by_more_than_one"
    return "decrease_fractional"


def _seconds_transition(previous: int | float | None, current: int | float | None) -> str:
    if previous is None or current is None:
        return "not_both_finite_numbers"
    if current < previous:
        return "decrease"
    if current > previous:
        return "increase"
    return "unchanged"


def _valid_match_token(present: bool, value: Any) -> str | None:
    if _match_id_state(present, value) == "nonempty_string":
        # Exact source string only; never trim or normalize a grouping key.
        return value
    return None


def _counter_dict(counter: Counter[str], order: tuple[str, ...]) -> dict[str, int]:
    return {key: int(counter.get(key, 0)) for key in order if counter.get(key, 0)}


def summarize_turn_chronology(
    records: Iterable[dict[str, Any]],
    *,
    expected_rows: int = EXPECTED_ROWS,
) -> dict[str, Any]:
    if not isinstance(expected_rows, int) or isinstance(expected_rows, bool) or expected_rows < 0:
        raise TurnChronologyError("expected turns row count is invalid")

    rows = 0
    match_id_states: Counter[str] = Counter()
    turn_no_states: Counter[str] = Counter()
    seconds_left_states: Counter[str] = Counter()
    matches: dict[str, dict[str, Any]] = {}

    for record in records:
        if not isinstance(record, dict):
            raise TurnChronologyError("decoded turns row is not an object")
        d_present, d_value = _own(record, "d")
        if not d_present or not isinstance(d_value, dict):
            raise TurnChronologyError("turn record has no object payload")

        match_present, match_value = _path(record, "d.matchId")
        turn_present, turn_value = _path(record, "d.turnNo")
        seconds_present, seconds_value = _path(record, "d.turn.secondsLeft")

        match_state = _match_id_state(match_present, match_value)
        turn_state = _number_state(turn_present, turn_value)
        seconds_state = _number_state(seconds_present, seconds_value)
        match_id_states[match_state] += 1
        turn_no_states[turn_state] += 1
        seconds_left_states[seconds_state] += 1
        rows += 1

        match_token = _valid_match_token(match_present, match_value)
        if match_token is None:
            continue

        current_turn = turn_value if turn_present and _finite_number(turn_value) else None
        current_seconds = seconds_value if seconds_present and _finite_number(seconds_value) else None
        state = matches.get(match_token)
        if state is None:
            state = {
                "rows": 0,
                "turn_no_rows": 0,
                "turn_no_values": set(),
                "turn_no_states": Counter(),
                "seconds_left_states": Counter(),
                "turn_transitions": Counter(),
                "seconds_transitions": Counter(),
                "joint_transitions": Counter(),
                "previous_turn": None,
                "previous_seconds": None,
                "previous_row_seen": False,
            }
            matches[match_token] = state

        state["rows"] += 1
        state["turn_no_states"][turn_state] += 1
        state["seconds_left_states"][seconds_state] += 1
        if current_turn is not None:
            state["turn_no_rows"] += 1
            state["turn_no_values"].add(current_turn)

        if state["previous_row_seen"]:
            turn_transition = _turn_transition(state["previous_turn"], current_turn)
            seconds_transition = _seconds_transition(state["previous_seconds"], current_seconds)
            state["turn_transitions"][turn_transition] += 1
            state["seconds_transitions"][seconds_transition] += 1
            if (turn_transition != "not_both_finite_numbers"
                    and seconds_transition != "not_both_finite_numbers"):
                state["joint_transitions"][(turn_transition, seconds_transition)] += 1

        state["previous_turn"] = current_turn
        state["previous_seconds"] = current_seconds
        state["previous_row_seen"] = True

    if rows != expected_rows:
        raise TurnChronologyError("turns family row count differs from pinned denominator")
    for counter in (match_id_states, turn_no_states, seconds_left_states):
        if sum(counter.values()) != rows:
            raise TurnChronologyError("field-state counts do not reconcile to turns row denominator")

    all_turn_transitions: Counter[str] = Counter()
    all_seconds_transitions: Counter[str] = Counter()
    all_joint_transitions: Counter[tuple[str, str]] = Counter()
    match_rows_buckets: Counter[str] = Counter()
    matches_with_numeric_turn_rows = 0
    matches_with_multiple_numeric_turn_rows = 0
    matches_with_multiple_distinct_turn_numbers = 0
    matches_with_repeated_turn_number_values = 0
    matches_with_noninteger_turn_numbers = 0
    matches_with_negative_turn_numbers = 0
    matches_with_missing_or_malformed_turn_numbers = 0
    matches_with_any_decrease = 0
    matches_with_any_forward_gap = 0
    matches_with_any_equal_adjacent_turn_number = 0
    matches_with_all_adjacent_rows_finite_turn_numbers = 0
    matches_with_strict_plus_one_source_order = 0
    matches_with_any_numeric_seconds_left = 0
    matches_with_seconds_left_decrease = 0
    matches_with_seconds_left_increase = 0
    matches_with_seconds_left_unchanged = 0
    matches_with_comparable_turn_and_seconds_pairs = 0

    for state in matches.values():
        match_rows_buckets[_row_bucket(state["rows"])] += 1
        turn_counts = state["turn_transitions"]
        seconds_counts = state["seconds_transitions"]
        all_turn_transitions.update(turn_counts)
        all_seconds_transitions.update(seconds_counts)
        all_joint_transitions.update(state["joint_transitions"])

        numeric_rows = state["turn_no_rows"]
        unique_numbers = len(state["turn_no_values"])
        if numeric_rows:
            matches_with_numeric_turn_rows += 1
        if numeric_rows >= 2:
            matches_with_multiple_numeric_turn_rows += 1
        if unique_numbers >= 2:
            matches_with_multiple_distinct_turn_numbers += 1
        if numeric_rows > unique_numbers:
            matches_with_repeated_turn_number_values += 1
        if any(not _is_integral(value) for value in state["turn_no_values"]):
            matches_with_noninteger_turn_numbers += 1
        if state["turn_no_states"]["number_negative_integer"] or state["turn_no_states"]["number_negative_fractional"]:
            matches_with_negative_turn_numbers += 1
        if any(state["turn_no_states"][name] for name in (
            "missing", "null", "malformed_type", "malformed_number"
        )):
            matches_with_missing_or_malformed_turn_numbers += 1
        if any(turn_counts[name] for name in (
            "decrease_by_one", "decrease_by_more_than_one", "decrease_fractional"
        )):
            matches_with_any_decrease += 1
        if turn_counts["increase_by_more_than_one"]:
            matches_with_any_forward_gap += 1
        if turn_counts["same_finite_number"]:
            matches_with_any_equal_adjacent_turn_number += 1

        if state["rows"] >= 2:
            adjacent = state["rows"] - 1
            if turn_counts["not_both_finite_numbers"] == 0:
                matches_with_all_adjacent_rows_finite_turn_numbers += 1
                if turn_counts["increase_by_one"] == adjacent:
                    matches_with_strict_plus_one_source_order += 1

        numeric_seconds = sum(
            count for name, count in state["seconds_left_states"].items()
            if name.startswith("number_")
        )
        if numeric_seconds:
            matches_with_any_numeric_seconds_left += 1
        if seconds_counts["decrease"]:
            matches_with_seconds_left_decrease += 1
        if seconds_counts["increase"]:
            matches_with_seconds_left_increase += 1
        if seconds_counts["unchanged"]:
            matches_with_seconds_left_unchanged += 1
        if sum(state["joint_transitions"].values()):
            matches_with_comparable_turn_and_seconds_pairs += 1

    adjacent_pairs = sum(max(0, state["rows"] - 1) for state in matches.values())
    turn_transitions_total = sum(all_turn_transitions.values())
    seconds_transitions_total = sum(all_seconds_transitions.values())
    if turn_transitions_total != adjacent_pairs or seconds_transitions_total != adjacent_pairs:
        raise TurnChronologyError("adjacent source-row transition counts do not reconcile")
    if sum(all_joint_transitions.values()) > adjacent_pairs:
        raise TurnChronologyError("joint transition counts exceed adjacent source-row denominator")

    joint_rows = [
        {
            "turn_no_transition": turn_transition,
            "seconds_left_transition": seconds_transition,
            "adjacent_row_pairs": int(count),
        }
        for (turn_transition, seconds_transition), count in sorted(all_joint_transitions.items())
    ]

    return {
        "rows": rows,
        "field_state_counts": {
            "matchId": {
                "row_denominator": rows,
                "states": _counter_dict(match_id_states, MATCH_ID_STATES),
            },
            "turnNo": {
                "row_denominator": rows,
                "states": _counter_dict(turn_no_states, NUMBER_STATES),
            },
            "turn.secondsLeft": {
                "row_denominator": rows,
                "states": _counter_dict(seconds_left_states, NUMBER_STATES),
            },
        },
        "grouping": {
            "valid_match_id_rule": "exact_nonempty_string_d.matchId",
            "rows_with_valid_match_id": int(match_id_states["nonempty_string"]),
            "rows_without_valid_match_id": rows - int(match_id_states["nonempty_string"]),
            "distinct_match_groups": len(matches),
            "rows_per_match_group_bucket_counts": {
                key: int(value) for key, value in sorted(match_rows_buckets.items())
            },
            "match_ids_transient_only": True,
            "match_ids_or_hashes_emitted": False,
        },
        "source_row_order_adjacency": {
            "order_definition": "original Parquet iteration order within each exact nonempty string matchId group",
            "adjacent_same_match_row_pairs": adjacent_pairs,
            "turn_no_transition_denominator": adjacent_pairs,
            "turn_no_transition_counts": _counter_dict(all_turn_transitions, TURN_TRANSITIONS),
            "seconds_left_transition_denominator": adjacent_pairs,
            "seconds_left_transition_counts": _counter_dict(all_seconds_transitions, SECONDS_TRANSITIONS),
            "joint_finite_turn_no_seconds_left_pair_denominator": int(sum(all_joint_transitions.values())),
            "joint_finite_turn_no_seconds_left_transition_counts": joint_rows,
        },
        "per_match_aggregate_counts": {
            "match_group_denominator": len(matches),
            "matches_with_numeric_turn_no": matches_with_numeric_turn_rows,
            "matches_with_multiple_numeric_turn_no_rows": matches_with_multiple_numeric_turn_rows,
            "matches_with_multiple_distinct_turn_no_values": matches_with_multiple_distinct_turn_numbers,
            "matches_with_repeated_turn_no_values": matches_with_repeated_turn_number_values,
            "matches_with_noninteger_turn_no": matches_with_noninteger_turn_numbers,
            "matches_with_negative_turn_no": matches_with_negative_turn_numbers,
            "matches_with_missing_null_or_malformed_turn_no": matches_with_missing_or_malformed_turn_numbers,
            "matches_with_any_turn_no_decrease_in_source_order": matches_with_any_decrease,
            "matches_with_any_turn_no_forward_gap_over_one_in_source_order": matches_with_any_forward_gap,
            "matches_with_any_equal_adjacent_turn_no_in_source_order": matches_with_any_equal_adjacent_turn_number,
            "matches_with_all_adjacent_rows_having_finite_turn_no": matches_with_all_adjacent_rows_finite_turn_numbers,
            "matches_with_every_adjacent_turn_no_pair_increasing_by_one": matches_with_strict_plus_one_source_order,
            "matches_with_any_finite_seconds_left": matches_with_any_numeric_seconds_left,
            "matches_with_any_seconds_left_decrease_in_source_order": matches_with_seconds_left_decrease,
            "matches_with_any_seconds_left_increase_in_source_order": matches_with_seconds_left_increase,
            "matches_with_any_unchanged_adjacent_seconds_left": matches_with_seconds_left_unchanged,
            "matches_with_comparable_finite_turn_no_and_seconds_left_pairs": matches_with_comparable_turn_and_seconds_pairs,
        },
        "scope": {
            "ordering": "Parquet_iteration_order_within_matchId_group_only",
            "timestamp_path": "d.t",
            "timestamp_unit_epoch_timezone_order": "unverified_not_read_or_used",
            "turnNo_semantics": "not_established",
            "secondsLeft_semantics": "not_established",
            "raw_values_emitted": False,
            "identifiers_or_hashes_emitted": False,
            "row_level_sequences_emitted": False,
            "per_match_outputs_emitted": False,
        },
        "limitations": [
            "This report counts categorical changes between adjacent rows in original Parquet iteration order within each exact nonempty string matchId group; it does not assert that this order is chronological.",
            "The semantics of d.turnNo and d.turn.secondsLeft are unverified. Repeated, increasing, decreasing or fractional numeric observations are not interpreted as turn progression, countdown, reset or elapsed time.",
            "Numeric d.t is not read, sorted, converted or used; its unit, epoch, timezone and relationship to row order remain unknown.",
            "Match IDs are transient in-memory grouping keys only. No source values, identifiers, hashes, per-match results or row-level sequences are emitted.",
            "The turns-family perspective and authenticated actor/viewer/owner binding remain unknown. This report is not a join to raw snapshots, logs, matches, accounts or participants.",
            "The output does not establish server permissions, action legality, mechanics support, current-client behavior or WPR suitability.",
        ],
    }


def _row_bucket(count: int) -> str:
    if count == 1:
        return "one"
    if count <= 5:
        return "two_to_five"
    if count <= 10:
        return "six_to_ten"
    return "over_ten"


def _read_manifest(source_dir: Path) -> tuple[dict[str, Any], str]:
    path = Path(source_dir) / "manifest.json"
    if not path.is_file():
        raise TurnChronologyError("pinned artifact is missing manifest.json")
    digest = sha256_file(path)
    if digest != PINNED_MANIFEST_SHA256:
        raise TurnChronologyError("pinned manifest identity mismatch")
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise TurnChronologyError("pinned manifest is not valid UTF-8 JSON") from error
    if manifest.get("archive", {}).get("sha256") != PINNED_ARCHIVE_SHA256:
        raise TurnChronologyError("pinned source archive identity mismatch")
    return manifest, digest


def _iter_turn_records(parquet_path: Path):
    try:
        import pyarrow as pa
        import pyarrow.parquet as pq
    except ImportError as error:
        raise TurnChronologyError("pyarrow==18.1.0 is required for the pinned Parquet read") from error
    parquet = pq.ParquetFile(parquet_path)
    if parquet.metadata.num_rows != EXPECTED_ROWS:
        raise TurnChronologyError("turns Parquet metadata row count differs from pinned denominator")
    if ORIGINAL_JSON_COLUMN not in parquet.schema_arrow.names:
        raise TurnChronologyError("turns Parquet original_json column is missing")
    if not pa.types.is_string(parquet.schema_arrow.field(ORIGINAL_JSON_COLUMN).type):
        raise TurnChronologyError("turns Parquet original_json column is not a string")
    rows = 0
    for batch in parquet.iter_batches(batch_size=8192, columns=[ORIGINAL_JSON_COLUMN]):
        for raw_json in batch.column(0).to_pylist():
            if not isinstance(raw_json, str):
                raise TurnChronologyError("turns original_json contains a non-string value")
            try:
                record = json.loads(raw_json, parse_constant=_parse_constant)
            except json.JSONDecodeError as error:
                raise TurnChronologyError("turns original_json contains malformed JSON") from error
            if not isinstance(record, dict):
                raise TurnChronologyError("turns original_json root is not an object")
            rows += 1
            yield record
    if rows != EXPECTED_ROWS:
        raise TurnChronologyError("turns Parquet iterator row count differs from pinned denominator")


def build_report(artifact_dir: Path) -> dict[str, Any]:
    source_dir = Path(artifact_dir)
    manifest, manifest_sha256 = _read_manifest(source_dir)
    parquet_meta = manifest.get("parquet", {})
    family_counts = manifest.get("totals", {}).get("family_counts", {})
    descriptor = parquet_meta.get(FAMILY) if isinstance(parquet_meta, dict) else None
    if not isinstance(descriptor, dict):
        raise TurnChronologyError("pinned turns Parquet descriptor is missing")
    if family_counts.get(FAMILY) != EXPECTED_ROWS or descriptor.get("rows") != EXPECTED_ROWS:
        raise TurnChronologyError("pinned turns family row count mismatch")
    file_name = descriptor.get("path")
    if not isinstance(file_name, str) or Path(file_name).name != file_name:
        raise TurnChronologyError("pinned turns Parquet path is invalid")
    path = source_dir / file_name
    if not path.is_file():
        raise TurnChronologyError("pinned turns Parquet file is missing")
    actual_bytes = path.stat().st_size
    actual_sha256 = sha256_file(path)
    if actual_bytes != descriptor.get("bytes") or actual_sha256 != descriptor.get("sha256"):
        raise TurnChronologyError("pinned turns Parquet size/SHA mismatch")

    turns = summarize_turn_chronology(_iter_turn_records(path), expected_rows=EXPECTED_ROWS)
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
    grouping = turns["grouping"]
    adjacency = turns["source_row_order_adjacency"]
    lines = [
        "# Pinned turn-number / seconds-left source-row progression census",
        "",
        "Aggregate-only analysis of original Parquet iteration order within transient match groups. This is not a chronology or clock interpretation.",
        "",
        f"- Source run: {source['workflow_run_id']}",
        f"- Source archive SHA-256: {source['source_archive_sha256']}",
        f"- Parser manifest SHA-256: {source['parser_manifest_sha256']}",
        f"- Turns rows: {turns['rows']:,}",
        f"- Exact nonempty string match groups: {grouping['distinct_match_groups']:,}",
        f"- Same-match adjacent source-row pairs: {adjacency['adjacent_same_match_row_pairs']:,}",
        "",
        "## Field-state counts",
        "",
        "| Field | State | Rows | Denominator |",
        "|---|---|---:|---:|",
    ]
    for field, result in turns["field_state_counts"].items():
        for state, count in result["states"].items():
            lines.append(f"| {field} | {state} | {count:,} | {result['row_denominator']:,} |")
    lines.extend([
        "",
        "## Adjacent source-row transition counts",
        "",
        "| turnNo transition | Adjacent same-match row pairs |",
        "|---|---:|",
    ])
    for transition, count in adjacency["turn_no_transition_counts"].items():
        lines.append(f"| {transition} | {count:,} |")
    lines.extend([
        "",
        "| secondsLeft transition | Adjacent same-match row pairs |",
        "|---|---:|",
    ])
    for transition, count in adjacency["seconds_left_transition_counts"].items():
        lines.append(f"| {transition} | {count:,} |")
    lines.extend([
        "",
        "## Joint finite transition counts",
        "",
        "| turnNo transition | secondsLeft transition | Adjacent row pairs |",
        "|---|---|---:|",
    ])
    for row in adjacency["joint_finite_turn_no_seconds_left_transition_counts"]:
        lines.append(
            f"| {row['turn_no_transition']} | {row['seconds_left_transition']} | {row['adjacent_row_pairs']:,} |"
        )
    lines.extend([
        "",
        "## Per-match aggregate counts",
        "",
        "| Measure | Match groups |",
        "|---|---:|",
    ])
    for key, value in turns["per_match_aggregate_counts"].items():
        lines.append(f"| {key} | {value:,} |")
    lines.extend(["", "## Interpretation limits", ""])
    lines.extend(f"- {item}" for item in turns["limitations"])
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", required=True, type=Path)
    parser.add_argument("--output-json", required=True, type=Path)
    parser.add_argument("--markdown", required=True, type=Path)
    args = parser.parse_args()
    try:
        report = build_report(args.artifact_dir)
        args.output_json.parent.mkdir(parents=True, exist_ok=True)
        args.markdown.parent.mkdir(parents=True, exist_ok=True)
        args.output_json.write_text(
            json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8"
        )
        args.markdown.write_text(render_markdown(report) + "\n", encoding="utf-8")
    except (TurnChronologyError, OSError) as error:
        print(f"Turn chronology census failed: {error}", file=sys.stderr)
        return 1
    grouping = report["turns"]["grouping"]
    adjacency = report["turns"]["source_row_order_adjacency"]
    print(
        "Analyzed pinned turns source-row adjacency: "
        f"{report['turns']['rows']:,} rows, "
        f"{grouping['distinct_match_groups']:,} match groups, "
        f"{adjacency['adjacent_same_match_row_pairs']:,} within-match adjacent pairs; aggregate-only."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
