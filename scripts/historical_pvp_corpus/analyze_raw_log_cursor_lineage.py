#!/usr/bin/env python3
"""Aggregate-only cross-family reconciliation of raw snapshot log batches.

Private match/log identifiers are used only as transient join keys in a temporary
SQLite database. The database is deleted before the process exits. Reports contain
fixed state categories and counts only; no identifiers, event contents or rows.
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
import math
import sqlite3
import tempfile
from pathlib import Path
from typing import Any, Iterable

try:
    from .analyze_pinned_match_logs import (
        AnalysisError,
        EXPECTED_ARCHIVE_SHA256,
        EXPECTED_MANIFEST_SHA256,
        SOURCE_HEAD_SHA,
        SOURCE_REPORT_SHA256,
        SOURCE_RUN_ID,
        iter_parquet_records,
        validate_artifact,
    )
except ImportError:  # direct script execution from a workflow
    from analyze_pinned_match_logs import (
        AnalysisError,
        EXPECTED_ARCHIVE_SHA256,
        EXPECTED_MANIFEST_SHA256,
        SOURCE_HEAD_SHA,
        SOURCE_REPORT_SHA256,
        SOURCE_RUN_ID,
        iter_parquet_records,
        validate_artifact,
    )

EXPECTED_LOG_ROWS = 7_016_751
EXPECTED_RAW_ROWS = 42_296
SCHEMA = "veyra.historical_pvp_raw_log_cursor_lineage.v1"


def exact_integer(value: Any) -> int | None:
    """Accept exact JSON integers, including integral finite floats, not booleans."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and math.isfinite(value) and value.is_integer():
        return int(value)
    return None


def identifier_state(mapping: dict[str, Any], key: str) -> str:
    if key not in mapping:
        return "missing"
    value = mapping[key]
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    number = exact_integer(value)
    if number is not None:
        if number > 0:
            return "integer_positive"
        if number == 0:
            return "integer_zero"
        return "integer_negative"
    if isinstance(value, (int, float)):
        return "fractional_or_non_finite_number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    if isinstance(value, dict):
        return "object"
    return "other"


def match_key_state(data: dict[str, Any]) -> str:
    if "matchId" not in data:
        return "missing"
    value = data["matchId"]
    if value is None:
        return "null"
    if isinstance(value, str):
        return "empty_string" if not value else "nonempty_string"
    return "other_type"


def valid_match_key(data: dict[str, Any]) -> str | None:
    value = data.get("matchId")
    return value if isinstance(value, str) and value else None


def raw_state(data: dict[str, Any]) -> Any:
    state = data.get("state")
    return state if isinstance(state, dict) else None


def build_cursor_lineage_report(
    log_records: Iterable[dict[str, Any]],
    raw_records: Iterable[dict[str, Any]],
    *,
    expected_log_rows: int | None = None,
    expected_raw_rows: int | None = None,
    temp_directory: str | Path | None = None,
) -> dict[str, Any]:
    """Join standalone logs to raw nested batches without retaining keys in output."""
    log_rows = 0
    raw_rows = 0
    log_key_states: Counter[str] = Counter()
    log_id_states: Counter[str] = Counter()
    raw_key_states: Counter[str] = Counter()
    raw_cursor_states: Counter[str] = Counter()
    new_logs_field_states: Counter[str] = Counter()
    nested_id_states: Counter[str] = Counter()
    nested_entry_shapes: Counter[str] = Counter()
    batch_order_classes: Counter[str] = Counter()
    cursor_comparisons: Counter[str] = Counter()

    standalone_valid_key_id_rows = 0
    raw_rows_with_eligible_match_key = 0
    raw_rows_with_array_batch = 0
    raw_rows_with_nonempty_batch = 0
    nested_entries = 0
    nested_valid_ids = 0
    nested_join_eligible = 0
    nested_without_match_key = 0
    nested_matched_occurrences = 0
    nested_unmatched_occurrences = 0
    nested_unique_pairs_inserted = 0
    nested_duplicate_ids_within_batches = 0
    batches_with_duplicate_ids = 0
    adjacent_pairs_total = 0
    adjacent_pairs_compared = 0
    adjacent_pairs_invalid = 0
    adjacent_pairs_increasing = 0
    adjacent_pairs_equal = 0
    adjacent_pairs_decreasing = 0
    rows_with_cursor_and_valid_nested_max = 0

    with tempfile.TemporaryDirectory(
        prefix="veyra-cursor-lineage-", dir=str(temp_directory) if temp_directory else None
    ) as scratch:
        db_path = Path(scratch) / "lineage.sqlite3"
        connection = sqlite3.connect(db_path)
        try:
            connection.execute("PRAGMA journal_mode=OFF")
            connection.execute("PRAGMA synchronous=OFF")
            connection.execute("PRAGMA temp_store=MEMORY")
            connection.execute("PRAGMA cache_size=-32768")
            connection.execute(
                "CREATE TABLE standalone (match_key TEXT NOT NULL, log_id TEXT NOT NULL, "
                "occurrences INTEGER NOT NULL, PRIMARY KEY(match_key, log_id)) WITHOUT ROWID"
            )
            connection.execute(
                "CREATE TABLE embedded_pairs (match_key TEXT NOT NULL, log_id TEXT NOT NULL, "
                "PRIMARY KEY(match_key, log_id)) WITHOUT ROWID"
            )

            pending: list[tuple[str, str]] = []
            for record in log_records:
                log_rows += 1
                data = record.get("d") if isinstance(record, dict) else None
                if not isinstance(data, dict):
                    raise AnalysisError("Pinned standalone log row has an invalid data object")

                key_state = match_key_state(data)
                id_state = identifier_state(data, "logId")
                log_key_states[key_state] += 1
                log_id_states[id_state] += 1
                match_key = valid_match_key(data)
                log_id = exact_integer(data.get("logId")) if "logId" in data else None
                if match_key is not None and log_id is not None:
                    standalone_valid_key_id_rows += 1
                    pending.append((match_key, str(log_id)))
                    if len(pending) >= 8192:
                        connection.executemany(
                            "INSERT INTO standalone(match_key, log_id, occurrences) VALUES (?, ?, 1) "
                            "ON CONFLICT(match_key, log_id) DO UPDATE SET occurrences=occurrences+1",
                            pending,
                        )
                        pending.clear()
            if pending:
                connection.executemany(
                    "INSERT INTO standalone(match_key, log_id, occurrences) VALUES (?, ?, 1) "
                    "ON CONFLICT(match_key, log_id) DO UPDATE SET occurrences=occurrences+1",
                    pending,
                )
            connection.commit()

            for record in raw_records:
                raw_rows += 1
                data = record.get("d") if isinstance(record, dict) else None
                if not isinstance(data, dict):
                    raise AnalysisError("Pinned raw snapshot row has an invalid data object")

                key_state = match_key_state(data)
                raw_key_states[key_state] += 1
                match_key = valid_match_key(data)
                if match_key is not None:
                    raw_rows_with_eligible_match_key += 1

                state = raw_state(data)
                if state is None:
                    new_logs_field_states["state_missing_or_non_object"] += 1
                    new_logs_field_states["missing"] += 1
                    cursor_present = False
                    cursor_value = None
                    batch_present = False
                    batch_value = None
                else:
                    cursor_present = "last_log_id" in state
                    cursor_value = state.get("last_log_id")
                    cursor_proxy = {"last_log_id": cursor_value} if cursor_present else {}
                    raw_cursor_states[identifier_state(cursor_proxy, "last_log_id")] += 1
                    batch_present = "new_logs" in state
                    batch_value = state.get("new_logs")
                    if not batch_present:
                        new_logs_field_states["missing"] += 1
                    elif batch_value is None:
                        new_logs_field_states["null"] += 1
                    elif isinstance(batch_value, list):
                        if batch_value:
                            new_logs_field_states["nonempty_array"] += 1
                            raw_rows_with_nonempty_batch += 1
                        else:
                            new_logs_field_states["empty_array"] += 1
                        raw_rows_with_array_batch += 1
                    else:
                        new_logs_field_states["other_type"] += 1

                if state is None:
                    cursor_proxy = {}
                    raw_cursor_states["missing"] += 1

                cursor_id = exact_integer(cursor_value) if cursor_present else None
                nested_ids: list[int | None] = []
                if not isinstance(batch_value, list):
                    continue

                for entry in batch_value:
                    nested_entries += 1
                    if not isinstance(entry, dict):
                        nested_entry_shapes["non_object"] += 1
                        nested_id_states["entry_not_object"] += 1
                        nested_ids.append(None)
                        continue

                    nested_entry_shapes["object"] += 1
                    id_state = identifier_state(entry, "id")
                    nested_id_states[id_state] += 1
                    log_id = exact_integer(entry.get("id")) if "id" in entry else None
                    nested_ids.append(log_id)
                    if log_id is None:
                        continue
                    nested_valid_ids += 1
                    if match_key is None:
                        nested_without_match_key += 1
                        continue

                    nested_join_eligible += 1
                    log_id_text = str(log_id)
                    found = connection.execute(
                        "SELECT 1 FROM standalone WHERE match_key=? AND log_id=? LIMIT 1",
                        (match_key, log_id_text),
                    ).fetchone() is not None
                    if found:
                        nested_matched_occurrences += 1
                    else:
                        nested_unmatched_occurrences += 1
                    connection.execute(
                        "INSERT OR IGNORE INTO embedded_pairs(match_key, log_id) VALUES (?, ?)",
                        (match_key, log_id_text),
                    )
                # Commit in modest batches to bound journal/memory overhead.
                if raw_rows % 1024 == 0:
                    connection.commit()

                valid_batch_ids = [value for value in nested_ids if value is not None]
                duplicates = len(valid_batch_ids) - len(set(valid_batch_ids))
                nested_duplicate_ids_within_batches += duplicates
                if duplicates:
                    batches_with_duplicate_ids += 1

                pair_count = max(0, len(nested_ids) - 1)
                adjacent_pairs_total += pair_count
                if pair_count == 0:
                    batch_order_classes["not_applicable"] += 1
                else:
                    increases = equals = decreases = invalid_pairs = 0
                    for left, right in zip(nested_ids, nested_ids[1:]):
                        if left is None or right is None:
                            invalid_pairs += 1
                            continue
                        adjacent_pairs_compared += 1
                        if right > left:
                            increases += 1
                            adjacent_pairs_increasing += 1
                        elif right == left:
                            equals += 1
                            adjacent_pairs_equal += 1
                        else:
                            decreases += 1
                            adjacent_pairs_decreasing += 1
                    adjacent_pairs_invalid += invalid_pairs
                    if invalid_pairs:
                        category = "incomplete_invalid_adjacent_entry"
                    elif increases == pair_count:
                        category = "strictly_increasing"
                    elif decreases == pair_count:
                        category = "strictly_decreasing"
                    elif increases == 0 and decreases == 0:
                        category = "all_equal"
                    elif decreases == 0:
                        category = "nondecreasing_with_duplicates"
                    elif increases == 0:
                        category = "nonincreasing_with_duplicates"
                    else:
                        category = "mixed"
                    batch_order_classes[category] += 1

                if cursor_id is None:
                    cursor_comparisons["cursor_not_valid_integer"] += 1
                elif not valid_batch_ids:
                    cursor_comparisons["no_valid_nested_ids"] += 1
                else:
                    rows_with_cursor_and_valid_nested_max += 1
                    maximum_nested_id = max(valid_batch_ids)
                    if maximum_nested_id == cursor_id:
                        cursor_comparisons["equal_to_nested_max"] += 1
                    elif cursor_id > maximum_nested_id:
                        cursor_comparisons["cursor_higher_than_nested_max"] += 1
                    else:
                        cursor_comparisons["cursor_lower_than_nested_max"] += 1

            connection.commit()
            unique_standalone_pairs = connection.execute(
                "SELECT COUNT(*) FROM standalone"
            ).fetchone()[0]
            duplicate_standalone_pair_excess = connection.execute(
                "SELECT COALESCE(SUM(occurrences - 1), 0) FROM standalone"
            ).fetchone()[0]
            standalone_pairs_with_duplicates = connection.execute(
                "SELECT COUNT(*) FROM standalone WHERE occurrences > 1"
            ).fetchone()[0]
            unique_embedded_pairs = connection.execute(
                "SELECT COUNT(*) FROM embedded_pairs"
            ).fetchone()[0]
            unique_embedded_pairs_found = connection.execute(
                "SELECT COUNT(*) FROM embedded_pairs AS e "
                "INNER JOIN standalone AS s USING(match_key, log_id)"
            ).fetchone()[0]
        finally:
            connection.close()

    if expected_log_rows is not None and log_rows != expected_log_rows:
        raise AnalysisError("Standalone log row denominator does not match the pinned corpus")
    if expected_raw_rows is not None and raw_rows != expected_raw_rows:
        raise AnalysisError("Raw snapshot row denominator does not match the pinned corpus")
    if sum(log_key_states.values()) != log_rows or sum(log_id_states.values()) != log_rows:
        raise AnalysisError("Standalone log state counts do not reconcile to log rows")
    if sum(raw_key_states.values()) != raw_rows or sum(raw_cursor_states.values()) != raw_rows:
        raise AnalysisError("Raw snapshot key/cursor state counts do not reconcile to raw rows")
    if sum(new_logs_field_states.values()) != raw_rows:
        raise AnalysisError("Raw new_logs field states do not reconcile to raw rows")
    if sum(nested_id_states.values()) != nested_entries:
        raise AnalysisError("Nested log ID states do not reconcile to nested occurrences")
    if adjacent_pairs_compared + adjacent_pairs_invalid != adjacent_pairs_total:
        raise AnalysisError("Nested adjacent-pair accounting does not reconcile")
    if nested_matched_occurrences + nested_unmatched_occurrences != nested_join_eligible:
        raise AnalysisError("Eligible embedded log occurrences do not reconcile to join results")

    return {
        "schema": SCHEMA,
        "source": {
            "workflow_run_id": SOURCE_RUN_ID,
            "parser_head_sha": SOURCE_HEAD_SHA,
            "archive_sha256": EXPECTED_ARCHIVE_SHA256,
            "manifest_sha256": EXPECTED_MANIFEST_SHA256,
            "coverage_report_sha256": SOURCE_REPORT_SHA256,
        },
        "scope": {
            "families": ["logs", "raw"],
            "rows_aggregated_only": True,
            "identifiers_used_only_as_transient_join_keys": True,
            "raw_rows_or_values_emitted": False,
            "match_or_log_identifiers_emitted": False,
            "temporary_join_index_deleted": True,
            "timestamps_or_time_units_used": False,
            "cursor_inclusivity_or_server_semantics_established": False,
            "current_client_semantics_established": False,
            "runtime_or_authorization_changed": False,
        },
        "counts": {
            "standalone_log_rows": log_rows,
            "standalone_log_match_key_states": dict(sorted(log_key_states.items())),
            "standalone_log_id_states": dict(sorted(log_id_states.items())),
            "standalone_rows_with_valid_match_key_and_integer_id": standalone_valid_key_id_rows,
            "unique_standalone_match_log_pairs": unique_standalone_pairs,
            "standalone_duplicate_pair_keys": standalone_pairs_with_duplicates,
            "standalone_duplicate_pair_occurrence_excess": duplicate_standalone_pair_excess,
            "raw_snapshot_rows": raw_rows,
            "raw_match_key_states": dict(sorted(raw_key_states.items())),
            "raw_rows_with_eligible_match_key": raw_rows_with_eligible_match_key,
            "raw_last_log_id_states": dict(sorted(raw_cursor_states.items())),
            "raw_new_logs_field_states": dict(sorted(new_logs_field_states.items())),
            "raw_rows_with_array_new_logs": raw_rows_with_array_batch,
            "raw_rows_with_nonempty_new_logs": raw_rows_with_nonempty_batch,
            "nested_log_occurrences": nested_entries,
            "nested_entry_shapes": dict(sorted(nested_entry_shapes.items())),
            "nested_log_id_states": dict(sorted(nested_id_states.items())),
            "nested_occurrences_with_valid_integer_id": nested_valid_ids,
            "nested_valid_ids_without_eligible_match_key": nested_without_match_key,
            "nested_occurrences_eligible_for_join": nested_join_eligible,
            "nested_occurrences_matching_standalone_log": nested_matched_occurrences,
            "nested_occurrences_without_standalone_match": nested_unmatched_occurrences,
            "unique_embedded_match_log_pairs": unique_embedded_pairs,
            "unique_embedded_pairs_found_in_standalone_logs": unique_embedded_pairs_found,
            "nested_duplicate_id_occurrence_excess_within_batch": nested_duplicate_ids_within_batches,
            "raw_batches_with_duplicate_ids": batches_with_duplicate_ids,
            "batch_order_classes": dict(sorted(batch_order_classes.items())),
            "nested_adjacent_pairs_total": adjacent_pairs_total,
            "nested_adjacent_pairs_compared": adjacent_pairs_compared,
            "nested_adjacent_pairs_with_invalid_entry": adjacent_pairs_invalid,
            "nested_adjacent_pairs_increasing": adjacent_pairs_increasing,
            "nested_adjacent_pairs_equal": adjacent_pairs_equal,
            "nested_adjacent_pairs_decreasing": adjacent_pairs_decreasing,
            "raw_rows_with_valid_cursor_and_nested_max": rows_with_cursor_and_valid_nested_max,
            "nested_max_vs_snapshot_last_log_id": dict(sorted(cursor_comparisons.items())),
            "row_denominators_reconciled": True,
            "occurrence_denominators_reconciled": True,
            "adjacent_pair_denominator_reconciled": True,
            "eligible_join_denominator_reconciled": True,
        },
        "interpretation_limits": [
            "A match requires an exact nonempty matchId string and exact integer log ID in both families.",
            "Nested occurrence coverage counts every reference; unique match/log pair coverage deduplicates by both private keys.",
            "Malformed nested entries break adjacent ordering comparisons rather than being skipped.",
            "Snapshot last_log_id is compared with the maximum valid nested ID in that same snapshot only.",
            "A higher snapshot cursor does not prove whether the endpoint cursor is inclusive or exclusive.",
            "Historical spectator snapshots do not establish current-client response behavior or action authority.",
            "No timestamp values or units are used.",
        ],
    }


def analyze_artifact(artifact_dir: Path) -> dict[str, Any]:
    paths = validate_artifact(artifact_dir)
    return build_cursor_lineage_report(
        iter_parquet_records(paths["logs"]),
        iter_parquet_records(paths["raw"]),
        expected_log_rows=EXPECTED_LOG_ROWS,
        expected_raw_rows=EXPECTED_RAW_ROWS,
    )


def render_markdown(result: dict[str, Any]) -> str:
    counts = result["counts"]
    lines = [
        "# Historical raw embedded-log cursor lineage",
        "",
        "Aggregate-only cross-family reconciliation. No raw IDs, participant values, event text or source rows are emitted.",
        "",
        f"- Source run: {result['source']['workflow_run_id']}",
        f"- Standalone logs: {counts['standalone_log_rows']:,}",
        f"- Raw snapshots: {counts['raw_snapshot_rows']:,}",
        f"- Nested log occurrences: {counts['nested_log_occurrences']:,}",
        f"- Join-eligible nested occurrences: {counts['nested_occurrences_eligible_for_join']:,}",
        f"- Nested occurrences matched to standalone logs: {counts['nested_occurrences_matching_standalone_log']:,}",
        f"- Nested occurrences without a standalone match: {counts['nested_occurrences_without_standalone_match']:,}",
        "",
        "## Nested ID states",
        "",
    ]
    lines.extend(f"- {key}: {value:,}" for key, value in counts["nested_log_id_states"].items())
    lines.extend(["", "## Standalone ID states", ""])
    lines.extend(f"- {key}: {value:,}" for key, value in counts["standalone_log_id_states"].items())
    lines.extend(["", "## Batch order classes", ""])
    lines.extend(f"- {key}: {value:,}" for key, value in counts["batch_order_classes"].items())
    lines.extend([
        "",
        "## Snapshot cursor comparison",
        "",
    ])
    lines.extend(
        f"- {key}: {value:,}"
        for key, value in counts["nested_max_vs_snapshot_last_log_id"].items()
    )
    lines.extend([
        "",
        "## Duplicate accounting",
        "",
        f"- Unique standalone match/log pairs: {counts['unique_standalone_match_log_pairs']:,}",
        f"- Standalone pair keys with repeated rows: {counts['standalone_duplicate_pair_keys']:,}",
        f"- Repeated standalone pair occurrence excess: {counts['standalone_duplicate_pair_occurrence_excess']:,}",
        f"- Unique embedded match/log pairs: {counts['unique_embedded_match_log_pairs']:,}",
        f"- Unique embedded pairs present in standalone logs: {counts['unique_embedded_pairs_found_in_standalone_logs']:,}",
        f"- Nested duplicate ID occurrence excess within batches: {counts['nested_duplicate_id_occurrence_excess_within_batch']:,}",
        "",
        "## Limits",
        "",
        *[f"- {item}" for item in result["interpretation_limits"]],
        "",
    ])
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--markdown", required=True, type=Path)
    args = parser.parse_args()
    result = analyze_artifact(args.artifact_dir)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.markdown.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    args.markdown.write_text(render_markdown(result), encoding="utf-8")
    print(
        "Analyzed pinned cursor lineage: "
        f"{result['counts']['standalone_log_rows']:,} standalone logs; "
        f"{result['counts']['raw_snapshot_rows']:,} raw snapshots; "
        f"{result['counts']['nested_log_occurrences']:,} nested occurrences; aggregate-only output."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
