#!/usr/bin/env python3
"""Aggregate-only readiness audit for the pinned historical PvP WPR dataset.

IDs are transient join keys only. No raw row values, participant identifiers,
names, or identifier hashes are emitted. Winner-side categories are descriptive
candidate observations, not accepted WPR labels.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
from typing import Any, Iterable

try:
    from .analyze_pinned_match_logs import (
        AnalysisError,
        EXPECTED_MANIFEST_SHA256,
        iter_parquet_records,
        sha256_file,
        validate_artifact as validate_existing_families,
    )
except ImportError:  # direct script execution places this directory on sys.path
    from analyze_pinned_match_logs import (
        AnalysisError,
        EXPECTED_MANIFEST_SHA256,
        iter_parquet_records,
        sha256_file,
        validate_artifact as validate_existing_families,
    )

EXPECTED_ADDITIONAL_ROWS = {"raw": 42_296, "turns": 492_520}
SCHEMA = "veyra.historical_pvp_wpr_readiness.v1"
SAFE_SIDES = {"ally", "enemy", "draw"}


def object_data(record: Any, family: str) -> dict[str, Any]:
    if not isinstance(record, dict) or not isinstance(record.get("d"), dict):
        raise AnalysisError("Pinned " + family + " row has an invalid data object")
    return record["d"]


def identity_key(value: Any) -> tuple[str, str] | None:
    """Transient, type-preserving key; callers must never serialize it."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, str):
        return ("str", value) if value else None
    if isinstance(value, int):
        return ("int", str(value))
    return None


def side_category(value: Any, *, present: bool = True) -> str:
    if not present:
        return "missing"
    if value is None:
        return "null"
    if not isinstance(value, str):
        return "other_redacted"
    if not value.strip():
        return "empty_string"
    normalized = value.strip().casefold()
    return normalized if normalized in SAFE_SIDES else "other_redacted"


def field_state(mapping: dict[str, Any], name: str) -> str:
    if name not in mapping:
        return "missing"
    value = mapping[name]
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean_true" if value else "boolean_false"
    if isinstance(value, str):
        return "empty_string" if not value.strip() else "nonempty_string"
    if isinstance(value, (int, float)):
        return "number_zero" if value == 0 else "number_nonzero"
    if isinstance(value, list):
        return "empty_array" if not value else "nonempty_array"
    if isinstance(value, dict):
        return "empty_object" if not value else "nonempty_object"
    return "other"


def safe_cohort(value: Any, allowed: set[str]) -> str:
    return value if isinstance(value, str) and value in allowed else "other_redacted"


def union_find_component_count(groups: Iterable[set[tuple[str, str]]]) -> tuple[int, int, int]:
    parent: dict[tuple[str, str], tuple[str, str]] = {}

    def find(value: tuple[str, str]) -> tuple[str, str]:
        parent.setdefault(value, value)
        while parent[value] != value:
            parent[value] = parent[parent[value]]
            value = parent[value]
        return value

    def union(left: tuple[str, str], right: tuple[str, str]) -> None:
        a, b = find(left), find(right)
        if a != b:
            parent[b] = a

    observed_matches: set[tuple[str, str]] = set()
    for group in groups:
        if not group:
            continue
        ordered = list(group)
        observed_matches.update(ordered)
        for item in ordered[1:]:
            union(ordered[0], item)
    sizes = Counter(find(item) for item in observed_matches)
    return len(sizes), len(observed_matches), max(sizes.values(), default=0)


def aggregate_wpr_readiness(
    match_records: Iterable[dict[str, Any]],
    raw_records: Iterable[dict[str, Any]],
    turn_records: Iterable[dict[str, Any]],
) -> dict[str, Any]:
    """Join family rows transiently and emit aggregate-only readiness evidence."""
    match_rows = 0
    match_rows_without_key = 0
    duplicate_match_rows = 0
    match_summaries: dict[tuple[str, str], set[tuple[str, str, str]]] = {}
    match_cohorts: Counter = Counter()
    result_states: Counter = Counter()
    winner_states: Counter = Counter()
    my_side_categories: Counter = Counter()

    for record in match_records:
        data = object_data(record, "match")
        match_rows += 1
        version = safe_cohort(data.get("ver"), {"0.5.2.0", "0.5.3.0"})
        mode = safe_cohort(data.get("mode"), {"solo", "team"})
        match_cohorts[(version, mode)] += 1
        result_states[field_state(data, "result")] += 1
        winner_states[field_state(data, "winner")] += 1
        my_side_categories[side_category(data.get("mySide"), present="mySide" in data)] += 1
        match_key = identity_key(data.get("matchId"))
        if match_key is None:
            match_rows_without_key += 1
            continue
        signature = (field_state(data, "result"), field_state(data, "winner"), field_state(data, "ended"))
        if match_key in match_summaries:
            duplicate_match_rows += 1
            match_summaries[match_key].add(signature)
        else:
            match_summaries[match_key] = {signature}

    raw_rows = 0
    raw_rows_without_key = 0
    raw_spectator_states: Counter = Counter()
    raw_viewer_sides: Counter = Counter()
    raw_match_winner_sides: Counter = Counter()
    raw_season_winner_sides: Counter = Counter()
    winner_field_agreement: Counter = Counter()
    candidate_viewer_outcomes: Counter = Counter()
    raw_by_match: dict[tuple[str, str], dict[str, Any]] = {}
    player_perspective_match_ids: set[tuple[str, str]] = set()

    for record in raw_records:
        data = object_data(record, "raw")
        raw_rows += 1
        match_key = identity_key(data.get("matchId"))
        if match_key is None:
            raw_rows_without_key += 1
        state = data.get("state") if isinstance(data.get("state"), dict) else {}
        viewer = state.get("viewer") if isinstance(state.get("viewer"), dict) else {}
        spectator = viewer.get("is_spectator")
        spectator_state = "spectator" if spectator is True else "player" if spectator is False else "unknown"
        raw_spectator_states[spectator_state] += 1
        viewer_side = side_category(viewer.get("side"), present="side" in viewer)
        raw_viewer_sides[viewer_side] += 1

        match_state = state.get("match") if isinstance(state.get("match"), dict) else {}
        season_match = state.get("season_match") if isinstance(state.get("season_match"), dict) else {}
        match_winner = side_category(match_state.get("winner_side"), present="winner_side" in match_state)
        season_winner = side_category(season_match.get("winner_side"), present="winner_side" in season_match)
        raw_match_winner_sides[match_winner] += 1
        raw_season_winner_sides[season_winner] += 1
        comparable = match_winner in SAFE_SIDES and season_winner in SAFE_SIDES
        winner_field_agreement[
            "same" if comparable and match_winner == season_winner
            else "different" if comparable else "not_both_canonical"
        ] += 1

        row = None
        if match_key is not None:
            row = raw_by_match.setdefault(match_key, {
                "rows": 0, "match_winner_sides": set(), "season_winner_sides": set(),
            })
            row["rows"] += 1
            if match_winner in SAFE_SIDES:
                row["match_winner_sides"].add(match_winner)
            if season_winner in SAFE_SIDES:
                row["season_winner_sides"].add(season_winner)

        if spectator is False:
            if match_key is not None:
                player_perspective_match_ids.add(match_key)
            if viewer_side in {"ally", "enemy"} and season_winner in SAFE_SIDES:
                if season_winner == "draw":
                    candidate_viewer_outcomes["draw_candidate"] += 1
                elif season_winner == viewer_side:
                    candidate_viewer_outcomes["viewer_win_candidate"] += 1
                else:
                    candidate_viewer_outcomes["viewer_loss_candidate"] += 1
            else:
                candidate_viewer_outcomes["not_canonical_or_unoriented"] += 1
        else:
            candidate_viewer_outcomes["excluded_spectator_or_unknown"] += 1

    turn_rows = 0
    turn_rows_without_match = 0
    turn_rows_without_actor = 0
    turn_actor_ids: set[tuple[str, str]] = set()
    actor_matches: dict[tuple[str, str], set[tuple[str, str]]] = defaultdict(set)
    turns_by_match: Counter = Counter()

    for record in turn_records:
        data = object_data(record, "turn")
        turn_rows += 1
        match_key = identity_key(data.get("matchId"))
        if match_key is None:
            turn_rows_without_match += 1
            continue
        turns_by_match[match_key] += 1
        turn = data.get("turn") if isinstance(data.get("turn"), dict) else {}
        actor_key = identity_key(turn.get("userId"))
        if actor_key is None:
            turn_rows_without_actor += 1
            continue
        turn_actor_ids.add(actor_key)
        actor_matches[actor_key].add(match_key)

    component_count, actor_linked_match_count, largest_actor_component = union_find_component_count(
        actor_matches.values()
    )
    actors_in_multiple_matches = sum(1 for ids in actor_matches.values() if len(ids) > 1)
    turn_match_ids = set(turns_by_match)
    raw_match_ids = set(raw_by_match)
    summary_match_ids = set(match_summaries)
    intersections = {
        "summaries_and_raw": len(summary_match_ids & raw_match_ids),
        "summaries_and_turns": len(summary_match_ids & turn_match_ids),
        "raw_and_turns": len(raw_match_ids & turn_match_ids),
        "all_three": len(summary_match_ids & raw_match_ids & turn_match_ids),
    }
    raw_winner_conflicts = {
        "match_winner_side": sum(1 for v in raw_by_match.values() if len(v["match_winner_sides"]) > 1),
        "season_match_winner_side": sum(1 for v in raw_by_match.values() if len(v["season_winner_sides"]) > 1),
    }

    return {
        "schema": SCHEMA,
        "source": {
            "workflow_run_id": 47816824681,
            "workflow_head_sha": "b517c73391f62faa79464558abb8dbaeb3dc956a",
            "archive_sha256": "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053",
            "manifest_sha256": EXPECTED_MANIFEST_SHA256,
            "parquet_reader": "pyarrow==18.1.0",
            "raw_rows_emitted": False,
            "identifiers_emitted": False,
        },
        "counts": {
            "match_rows": match_rows,
            "unique_match_ids_in_summaries": len(summary_match_ids),
            "match_rows_without_key": match_rows_without_key,
            "duplicate_match_rows": duplicate_match_rows,
            "duplicate_match_ids_with_field_state_conflict": sum(1 for values in match_summaries.values() if len(values) > 1),
            "raw_rows": raw_rows,
            "unique_match_ids_in_raw": len(raw_match_ids),
            "raw_rows_without_key": raw_rows_without_key,
            "turn_rows": turn_rows,
            "unique_match_ids_in_turns": len(turn_match_ids),
            "turn_rows_without_match_key": turn_rows_without_match,
            "turn_rows_without_actor_key": turn_rows_without_actor,
            "unique_turn_user_ids": len(turn_actor_ids),
            "actors_seen_in_multiple_matches": actors_in_multiple_matches,
            "match_ids_linked_to_turn_actors": actor_linked_match_count,
            "actor_disjoint_components": component_count,
            "largest_actor_connected_component_matches": largest_actor_component,
            "raw_matches_with_turn_rows": len(raw_match_ids & turn_match_ids),
            "player_perspective_raw_rows": raw_spectator_states.get("player", 0),
            "player_perspective_unique_matches": len(player_perspective_match_ids),
            "player_perspective_matches_with_turn_rows": len(player_perspective_match_ids & turn_match_ids),
        },
        "join_intersections": intersections,
        "match_field_states": {
            "result": dict(sorted(result_states.items())),
            "winner": dict(sorted(winner_states.items())),
            "my_side": dict(sorted(my_side_categories.items())),
            "safe_version_mode_cohorts": {
                version + "|" + mode: count for (version, mode), count in sorted(match_cohorts.items())
            },
        },
        "raw_perspective": {
            "is_spectator_states": dict(sorted(raw_spectator_states.items())),
            "viewer_side_categories": dict(sorted(raw_viewer_sides.items())),
        },
        "winner_side_observations": {
            "match_winner_side_categories": dict(sorted(raw_match_winner_sides.items())),
            "season_match_winner_side_categories": dict(sorted(raw_season_winner_sides.items())),
            "within_snapshot_field_agreement": dict(sorted(winner_field_agreement.items())),
            "matches_with_conflicting_canonical_sides_across_snapshots": raw_winner_conflicts,
            "player_perspective_relative_outcome_candidates": dict(sorted(candidate_viewer_outcomes.items())),
            "label_status": "candidate_only_unverified_semantics_and_prediction_time",
        },
        "split_feasibility": {
            "match_disjoint_partition": "match_key_available_for_joined_rows",
            "actor_disjoint_grouping": "observed_turn_userId_association_graph_counted",
            "actor_disjoint_component_count": component_count,
            "shared_root_disjointness": "not_established_no_verified_shared_root_identity",
            "temporal_holdout": "not_established_timestamp_units_and_ordering_unverified",
            "prediction_time_contract": "not_established_no_verified_pre_outcome_snapshot_rule",
        },
        "readiness": {
            "status": "not_ready_for_real_data_wpr_fit_or_qualification",
            "reasons": [
                "match result/winner value semantics are not established by field presence or type",
                "raw winner_side is a candidate label until semantics and within-match consistency are corroborated",
                "player-perspective raw snapshots are a narrow subset and are not automatically unique matches",
                "historical timestamp units/order and pre-outcome prediction time are unverified",
                "shared-root ancestry disjointness is not established",
                "current viewer identity is not directly joined to player-perspective snapshots",
            ],
            "thresholds_frozen": False,
            "qualification_decision": "not_assessed",
        },
        "limitations": [
            "Match, actor and roster identifiers are transient in-memory join keys and are never serialized.",
            "Result and winner values are reduced to field states; no raw value, name or private value is emitted.",
            "Canonical winner_side categories are observations only and are not accepted ground-truth WPR labels.",
            "Actor connected components use turn.userId associations; they do not prove current-viewer identity.",
            "Timestamp units, temporal ordering, shared-root ancestry and prediction-time semantics remain unverified.",
            "This is descriptive readiness evidence, not model training, real-data WPR qualification, pilot-threshold freeze or release authorization.",
        ],
    }


def validate_artifact(artifact_dir: Path) -> dict[str, Path]:
    paths = validate_existing_families(artifact_dir)
    manifest = json.loads((Path(artifact_dir) / "manifest.json").read_text(encoding="utf-8"))
    parquet = manifest.get("parquet")
    if not isinstance(parquet, dict):
        raise AnalysisError("Pinned Parquet family inventory is invalid")
    for family, expected_rows in EXPECTED_ADDITIONAL_ROWS.items():
        descriptor = parquet.get(family)
        if not isinstance(descriptor, dict):
            raise AnalysisError("Pinned " + family + " Parquet descriptor is missing")
        path = Path(artifact_dir) / str(descriptor.get("path", ""))
        if not path.is_file() or path.stat().st_size != descriptor.get("bytes"):
            raise AnalysisError("Pinned " + family + " Parquet size/path mismatch")
        if descriptor.get("rows") != expected_rows or sha256_file(path) != descriptor.get("sha256"):
            raise AnalysisError("Pinned " + family + " Parquet identity mismatch")
        paths[family] = path
    return paths


def analyze_artifact(artifact_dir: Path) -> dict[str, Any]:
    paths = validate_artifact(artifact_dir)
    return aggregate_wpr_readiness(
        iter_parquet_records(paths["matches"]),
        iter_parquet_records(paths["raw"]),
        iter_parquet_records(paths["turns"]),
    )


def render_markdown(result: dict[str, Any]) -> str:
    counts = result["counts"]
    winners = result["winner_side_observations"]
    lines = [
        "# Pinned historical PvP WPR readiness audit",
        "",
        "Aggregate-only readiness receipt. No source IDs, names, raw rows, or private values are emitted.",
        "",
        f"- Source run: {result['source']['workflow_run_id']}",
        f"- Match summaries: {counts['match_rows']:,} rows / {counts['unique_match_ids_in_summaries']:,} unique keys",
        f"- Raw snapshots: {counts['raw_rows']:,} rows / {counts['unique_match_ids_in_raw']:,} unique match keys",
        f"- Turn rows: {counts['turn_rows']:,} rows / {counts['unique_match_ids_in_turns']:,} unique match keys",
        f"- Player-perspective raw snapshots: {counts['player_perspective_raw_rows']:,}",
        f"- Player-perspective unique matches: {counts['player_perspective_unique_matches']:,}",
        f"- Distinct turn.userId values (transient join keys only): {counts['unique_turn_user_ids']:,}",
        f"- Actors appearing in multiple matches: {counts['actors_seen_in_multiple_matches']:,}",
        f"- Actor-connected match components: {counts['actor_disjoint_components']:,}",
        "",
        "## Winner-side observations (not accepted labels)",
        "",
        "- Raw match winner-side categories: " + json.dumps(winners["match_winner_side_categories"], sort_keys=True),
        "- Raw season-match winner-side categories: " + json.dumps(winners["season_match_winner_side_categories"], sort_keys=True),
        "- Within-snapshot field agreement: " + json.dumps(winners["within_snapshot_field_agreement"], sort_keys=True),
        "- Player-perspective relative outcome candidates: " + json.dumps(winners["player_perspective_relative_outcome_candidates"], sort_keys=True),
        "",
        "## Readiness",
        "",
        result["readiness"]["status"],
        "",
    ]
    lines.extend("- " + reason for reason in result["readiness"]["reasons"])
    lines.extend(["", "## Split feasibility", ""])
    lines.extend("- " + key.replace("_", " ") + ": " + str(value) for key, value in result["split_feasibility"].items())
    lines.extend(["", "## Scope limits", ""])
    lines.extend("- " + limitation for limitation in result["limitations"])
    return "\n".join(lines) + "\n"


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
        "Audited pinned WPR readiness: "
        + f"{result['counts']['match_rows']:,} matches, "
        + f"{result['counts']['raw_rows']:,} raw snapshots, "
        + f"{result['counts']['turn_rows']:,} turn rows; aggregate-only."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
