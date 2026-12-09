#!/usr/bin/env python3
"""Aggregate exact-typed same-match group coverage for historical turns and raw snapshots.

Match IDs are transient in-memory join keys. This report counts group overlap
and raw viewer-context categories only; it never links individual rows.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable

try:
    from .audit_raw_privacy import (
        PINNED_ARCHIVE_SHA256, PINNED_SOURCE_HEAD_SHA, PINNED_SOURCE_RUN_ID, sha256_file,
    )
    from .summarize_turns_same_row_control import (
        EXPECTED_ROWS as EXPECTED_TURNS_ROWS,
        MALFORMED_CONSTANT as TURNS_MALFORMED_CONSTANT,
        _iter_turn_records, _read_manifest as read_pinned_manifest,
    )
    from .summarize_raw_misc_schema import (
        _MALFORMED_JSON_VALUE as RAW_MALFORMED_JSON_VALUE, _iter_family_records,
    )
except ImportError:
    from audit_raw_privacy import (
        PINNED_ARCHIVE_SHA256, PINNED_SOURCE_HEAD_SHA, PINNED_SOURCE_RUN_ID, sha256_file,
    )
    from summarize_turns_same_row_control import (
        EXPECTED_ROWS as EXPECTED_TURNS_ROWS,
        MALFORMED_CONSTANT as TURNS_MALFORMED_CONSTANT,
        _iter_turn_records, _read_manifest as read_pinned_manifest,
    )
    from summarize_raw_misc_schema import (
        _MALFORMED_JSON_VALUE as RAW_MALFORMED_JSON_VALUE, _iter_family_records,
    )

SCHEMA = "veyra.historical_pvp_turns_raw_match_group_coverage.v1"
EXPECTED_RAW_ROWS = 42_296
RAW_ROW_CONTEXTS = ("player_context", "spectator_context", "unclassified_context")
RAW_GROUP_CONTEXTS = (
    "player_only", "spectator_only", "both_player_and_spectator",
    "player_and_unclassified", "spectator_and_unclassified",
    "all_three_contexts", "unclassified_only",
)


class MatchGroupCoverageError(ValueError):
    """Raised when the pinned input or aggregate denominator is invalid."""


def _match_id_state(present: bool, value: Any) -> str:
    if not present:
        return "missing"
    if value is None:
        return "null"
    if value is TURNS_MALFORMED_CONSTANT or value is RAW_MALFORMED_JSON_VALUE:
        return "malformed_number"
    if isinstance(value, str):
        return "nonempty_string" if value.strip() else "empty_string"
    if isinstance(value, bool):
        return "malformed_type"
    if isinstance(value, (int, float)):
        if isinstance(value, float) and not math.isfinite(value):
            return "malformed_number"
        if value == 0:
            return "number_zero"
        return "number_positive" if value > 0 else "number_negative"
    return "malformed_type"


def _match_token(state: str, value: Any) -> tuple[str, Any] | None:
    """Return a typed transient key; strings and numbers are never coerced."""
    if state == "nonempty_string":
        return ("string", value)
    if state in ("number_zero", "number_positive", "number_negative"):
        return ("number", value)
    return None


def _path(record: dict[str, Any], dotted_path: str) -> tuple[bool, Any]:
    current: Any = record
    for component in dotted_path.split("."):
        if not isinstance(current, dict) or component not in current:
            return False, None
        current = current[component]
    return True, current


def _boolean_state(present: bool, value: Any) -> str:
    if not present:
        return "missing"
    if value is None:
        return "null"
    if value is True:
        return "boolean_true"
    if value is False:
        return "boolean_false"
    return "malformed_type"


def _raw_row_context(record: dict[str, Any]) -> tuple[str, str, str]:
    sp, sv = _path(record, "d.viewer.is_spectator")
    mp, mv = _path(record, "d.me.in_match")
    spectator = _boolean_state(sp, sv)
    in_match = _boolean_state(mp, mv)
    if spectator == "boolean_false" and in_match == "boolean_true":
        context = "player_context"
    elif spectator == "boolean_true" and in_match == "boolean_false":
        context = "spectator_context"
    else:
        context = "unclassified_context"
    return context, spectator, in_match


def _raw_group_context(counts: Counter[str]) -> str:
    state = (
        counts["player_context"] > 0,
        counts["spectator_context"] > 0,
        counts["unclassified_context"] > 0,
    )
    return {
        (True, False, False): "player_only",
        (False, True, False): "spectator_only",
        (True, True, False): "both_player_and_spectator",
        (True, False, True): "player_and_unclassified",
        (False, True, True): "spectator_and_unclassified",
        (True, True, True): "all_three_contexts",
        (False, False, True): "unclassified_only",
    }[state]


def summarize_match_group_coverage(
    turn_records: Iterable[dict[str, Any]],
    raw_records: Iterable[dict[str, Any]],
    *,
    expected_turn_rows: int = EXPECTED_TURNS_ROWS,
    expected_raw_rows: int = EXPECTED_RAW_ROWS,
) -> dict[str, Any]:
    if not isinstance(expected_turn_rows, int) or expected_turn_rows < 0:
        raise MatchGroupCoverageError("expected turns denominator is invalid")
    if not isinstance(expected_raw_rows, int) or expected_raw_rows < 0:
        raise MatchGroupCoverageError("expected raw denominator is invalid")

    turn_match_rows: Counter[tuple[str, Any]] = Counter()
    turn_match_states: Counter[str] = Counter()
    turns_rows = 0
    for record in turn_records:
        if not isinstance(record, dict) or not isinstance(record.get("d"), dict):
            raise MatchGroupCoverageError("turns row has no object payload")
        present, value = _path(record, "d.matchId")
        state = _match_id_state(present, value)
        turn_match_states[state] += 1
        token = _match_token(state, value)
        if token is not None:
            turn_match_rows[token] += 1
        turns_rows += 1

    raw_group_rows: dict[tuple[str, Any], Counter[str]] = defaultdict(Counter)
    raw_match_states: Counter[str] = Counter()
    raw_context_counts: Counter[str] = Counter()
    raw_flag_tuples: Counter[tuple[str, str]] = Counter()
    raw_rows = 0
    for record in raw_records:
        if not isinstance(record, dict) or not isinstance(record.get("d"), dict):
            raise MatchGroupCoverageError("raw row has no object payload")
        present, value = _path(record, "d.matchId")
        state = _match_id_state(present, value)
        raw_match_states[state] += 1
        context, spectator_state, in_match_state = _raw_row_context(record)
        raw_context_counts[context] += 1
        raw_flag_tuples[(spectator_state, in_match_state)] += 1
        token = _match_token(state, value)
        if token is not None:
            raw_group_rows[token][context] += 1
        raw_rows += 1

    if turns_rows != expected_turn_rows:
        raise MatchGroupCoverageError("turns row count differs from pinned denominator")
    if raw_rows != expected_raw_rows:
        raise MatchGroupCoverageError("raw row count differs from pinned denominator")
    if sum(turn_match_states.values()) != turns_rows:
        raise MatchGroupCoverageError("turns matchId states do not reconcile")
    if sum(raw_match_states.values()) != raw_rows:
        raise MatchGroupCoverageError("raw matchId states do not reconcile")
    if sum(raw_context_counts.values()) != raw_rows:
        raise MatchGroupCoverageError("raw viewer-context rows do not reconcile")

    turn_groups = set(turn_match_rows)
    raw_groups = set(raw_group_rows)
    overlap_groups = turn_groups & raw_groups
    turn_only_groups = turn_groups - raw_groups
    raw_only_groups = raw_groups - turn_groups

    overlap_by_group_context: Counter[str] = Counter()
    turn_rows_by_group_context: Counter[str] = Counter()
    raw_rows_by_context_in_overlap: Counter[str] = Counter()
    raw_only_rows_by_context: Counter[str] = Counter()
    for token in overlap_groups:
        group_context = _raw_group_context(raw_group_rows[token])
        overlap_by_group_context[group_context] += 1
        turn_rows_by_group_context[group_context] += turn_match_rows[token]
        for context, count in raw_group_rows[token].items():
            raw_rows_by_context_in_overlap[context] += count
    for token in raw_only_groups:
        for context, count in raw_group_rows[token].items():
            raw_only_rows_by_context[context] += count

    valid_turn_rows = sum(turn_match_rows.values())
    valid_raw_rows = sum(sum(values.values()) for values in raw_group_rows.values())
    turn_rows_in_overlap = sum(turn_match_rows[token] for token in overlap_groups)
    turn_rows_in_turn_only = sum(turn_match_rows[token] for token in turn_only_groups)
    raw_rows_in_overlap = sum(sum(raw_group_rows[token].values()) for token in overlap_groups)
    raw_rows_in_raw_only = sum(sum(raw_group_rows[token].values()) for token in raw_only_groups)

    if valid_turn_rows != turns_rows - turn_match_states["missing"] - turn_match_states["null"] - turn_match_states["empty_string"] - turn_match_states["malformed_number"] - turn_match_states["malformed_type"]:
        raise MatchGroupCoverageError("turns valid matchId row count does not reconcile")
    if valid_raw_rows != raw_rows - raw_match_states["missing"] - raw_match_states["null"] - raw_match_states["empty_string"] - raw_match_states["malformed_number"] - raw_match_states["malformed_type"]:
        raise MatchGroupCoverageError("raw valid matchId row count does not reconcile")
    if turn_rows_in_overlap + turn_rows_in_turn_only != valid_turn_rows:
        raise MatchGroupCoverageError("turns rows in overlap and turn-only groups do not reconcile")
    if raw_rows_in_overlap + raw_rows_in_raw_only != valid_raw_rows:
        raise MatchGroupCoverageError("raw rows in overlap and raw-only groups do not reconcile")
    if sum(overlap_by_group_context.values()) != len(overlap_groups):
        raise MatchGroupCoverageError("overlap group-context counts do not reconcile")
    if sum(turn_rows_by_group_context.values()) != turn_rows_in_overlap:
        raise MatchGroupCoverageError("turn rows by raw group context do not reconcile")
    if sum(raw_rows_by_context_in_overlap.values()) != raw_rows_in_overlap:
        raise MatchGroupCoverageError("raw rows by context in overlap do not reconcile")
    if sum(raw_only_rows_by_context.values()) != raw_rows_in_raw_only:
        raise MatchGroupCoverageError("raw-only rows by context do not reconcile")

    return {
        "schema": SCHEMA,
        "families": {
            "turns": {
                "row_denominator": turns_rows,
                "rows_with_valid_match_id": int(valid_turn_rows),
                "rows_without_valid_match_id": int(turns_rows - valid_turn_rows),
                "match_id_state_counts": {key: int(turn_match_states[key]) for key in (
                    "missing", "null", "empty_string", "nonempty_string",
                    "number_zero", "number_positive", "number_negative",
                    "malformed_number", "malformed_type",
                )},
                "distinct_valid_match_groups": len(turn_groups),
            },
            "raw": {
                "row_denominator": raw_rows,
                "rows_with_valid_match_id": int(valid_raw_rows),
                "rows_without_valid_match_id": int(raw_rows - valid_raw_rows),
                "match_id_state_counts": {key: int(raw_match_states[key]) for key in (
                    "missing", "null", "empty_string", "nonempty_string",
                    "number_zero", "number_positive", "number_negative",
                    "malformed_number", "malformed_type",
                )},
                "distinct_valid_match_groups": len(raw_groups),
                "row_context_counts": {key: int(raw_context_counts[key]) for key in RAW_ROW_CONTEXTS},
                "row_context_flag_tuple_counts": [
                    {"viewer_is_spectator_state": spectator, "me_in_match_state": in_match, "rows": int(count)}
                    for (spectator, in_match), count in sorted(raw_flag_tuples.items())
                ],
            },
        },
        "match_group_coverage": {
            "distinct_turns_match_groups": len(turn_groups),
            "distinct_raw_match_groups": len(raw_groups),
            "distinct_match_groups_in_both_families": len(overlap_groups),
            "distinct_turns_match_groups_without_raw": len(turn_only_groups),
            "distinct_raw_match_groups_without_turns": len(raw_only_groups),
            "overlap_raw_group_context_counts": {key: int(overlap_by_group_context[key]) for key in RAW_GROUP_CONTEXTS},
            "turns_rows_in_overlap_match_groups": int(turn_rows_in_overlap),
            "turns_rows_in_turn_only_match_groups": int(turn_rows_in_turn_only),
            "turns_rows_in_overlap_by_raw_group_context": {key: int(turn_rows_by_group_context[key]) for key in RAW_GROUP_CONTEXTS},
            "raw_snapshot_rows_in_overlap_match_groups": int(raw_rows_in_overlap),
            "raw_snapshot_rows_in_raw_only_match_groups": int(raw_rows_in_raw_only),
            "raw_snapshot_rows_in_overlap_by_row_context": {key: int(raw_rows_by_context_in_overlap[key]) for key in RAW_ROW_CONTEXTS},
            "raw_snapshot_rows_in_raw_only_by_row_context": {key: int(raw_only_rows_by_context[key]) for key in RAW_ROW_CONTEXTS},
        },
        "scope": {
            "join_field": "d.matchId",
            "join_mode": "exact_typed_match_id_groups_only",
            "match_id_keys_transient_only": True,
            "match_id_values_or_hashes_emitted": False,
            "turn_rows_joined_to_raw_snapshot_rows": False,
            "timestamp_turn_number_or_row_order_joined": False,
            "raw_viewer_context": {
                "player_context": "viewer.is_spectator=false and me.in_match=true on same raw row",
                "spectator_context": "viewer.is_spectator=true and me.in_match=false on same raw row",
                "unclassified_context": "all other missing/null/malformed/contradictory flag combinations",
            },
            "raw_values_emitted": False,
            "identifiers_or_names_emitted": False,
        },
        "limitations": [
            "This is exact-typed same-match group co-occurrence only; no turns row is linked to an individual raw snapshot.",
            "Raw player/spectator labels are same-row historical context categories and do not identify an account, actor, turn owner or permission.",
            "The perspective of every turns-family row remains unknown; no myTurn, turn.key or me inventory semantics are inferred.",
            "No chronology, timestamp unit/order, turn-number alignment, cursor semantics or event sequence is inferred.",
            "A same matchId in two Parquet families is not proof of same snapshot, same session lifecycle or a shared authenticated viewer.",
            "No raw IDs, ID hashes, participant names, skills, timestamps, row sequences or source values are emitted.",
            "The existing WPR no-fit disposition and production submission/activation locks are unchanged.",
        ],
    }


def _validated_family_file(source_dir: Path, manifest: dict[str, Any], family: str) -> tuple[Path, dict[str, Any]]:
    descriptor = manifest.get("parquet", {}).get(family)
    family_count = manifest.get("totals", {}).get("family_counts", {}).get(family)
    expected = EXPECTED_TURNS_ROWS if family == "turns" else EXPECTED_RAW_ROWS
    if not isinstance(descriptor, dict) or family_count != expected or descriptor.get("rows") != expected:
        raise MatchGroupCoverageError(f"{family}: manifest family denominator mismatch")
    file_name = descriptor.get("path")
    if not isinstance(file_name, str) or Path(file_name).name != file_name:
        raise MatchGroupCoverageError(f"{family}: invalid Parquet path")
    path = source_dir / file_name
    if not path.is_file():
        raise MatchGroupCoverageError(f"{family}: Parquet file missing")
    size = path.stat().st_size
    digest = sha256_file(path)
    if size != descriptor.get("bytes") or digest != descriptor.get("sha256"):
        raise MatchGroupCoverageError(f"{family}: Parquet size/SHA mismatch")
    return path, {"rows": expected, "bytes": size, "sha256": digest}


def build_report(artifact_dir: Path) -> dict[str, Any]:
    source_dir = Path(artifact_dir)
    manifest, manifest_sha = read_pinned_manifest(source_dir)
    turns_path, turns_file = _validated_family_file(source_dir, manifest, "turns")
    raw_path, raw_file = _validated_family_file(source_dir, manifest, "raw")
    turns_records = _iter_turn_records(turns_path)
    raw_records = _iter_family_records(raw_path, family="raw", expected_rows=EXPECTED_RAW_ROWS)
    report = summarize_match_group_coverage(turns_records, raw_records)
    report["source"] = {
        "workflow_run_id": PINNED_SOURCE_RUN_ID,
        "source_head_sha": PINNED_SOURCE_HEAD_SHA,
        "source_archive_sha256": PINNED_ARCHIVE_SHA256,
        "parser_manifest_sha256": manifest_sha,
        "family_files": {"turns": turns_file, "raw": raw_file},
    }
    return report


def render_markdown(report: dict[str, Any]) -> str:
    families = report["families"]
    coverage = report["match_group_coverage"]
    lines = [
        "# Turns to raw same-match group coverage",
        "",
        "Aggregate exact-typed match-group co-occurrence only. Individual turns rows are not linked to raw snapshots.",
        "",
        "| Measure | Count |",
        "|---|---:|",
        f"| Turns rows | {families['turns']['row_denominator']:,} |",
        f"| Raw rows | {families['raw']['row_denominator']:,} |",
        f"| Turns match groups | {coverage['distinct_turns_match_groups']:,} |",
        f"| Raw match groups | {coverage['distinct_raw_match_groups']:,} |",
        f"| Match groups in both families | {coverage['distinct_match_groups_in_both_families']:,} |",
        f"| Turns-only groups | {coverage['distinct_turns_match_groups_without_raw']:,} |",
        f"| Raw-only groups | {coverage['distinct_raw_match_groups_without_turns']:,} |",
        f"| Turns rows in overlap groups | {coverage['turns_rows_in_overlap_match_groups']:,} |",
        f"| Raw snapshots in overlap groups | {coverage['raw_snapshot_rows_in_overlap_match_groups']:,} |",
        "",
        "| Raw group context | Match groups | Turns rows in groups |",
        "|---|---:|---:|",
    ]
    for category in RAW_GROUP_CONTEXTS:
        lines.append(
            f"| {category} | {coverage['overlap_raw_group_context_counts'][category]:,} "
            f"| {coverage['turns_rows_in_overlap_by_raw_group_context'][category]:,} |"
        )
    lines.extend(["", "## Privacy and interpretation", ""])
    lines.extend(f"- {item}" for item in report["limitations"])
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
        args.output_json.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        args.markdown.write_text(render_markdown(report) + "\n", encoding="utf-8")
    except (ValueError, OSError) as error:
        print(f"Turns/raw match-group analysis failed: {error}", file=sys.stderr)
        return 1
    print(
        "Analyzed pinned turns/raw match groups: "
        f"{report['match_group_coverage']['distinct_match_groups_in_both_families']:,} overlap; aggregate-only."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
