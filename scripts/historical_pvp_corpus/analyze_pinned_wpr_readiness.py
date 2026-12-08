#!/usr/bin/env python3
"""Aggregate-only readiness audit for pinned historical PvP WPR snapshots."""
from __future__ import annotations
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path
from typing import Any, Iterable

try:
    from .analyze_pinned_match_logs import (
        AnalysisError, EXPECTED_ARCHIVE_SHA256, EXPECTED_MANIFEST_SHA256,
        iter_parquet_records, sha256_file, validate_artifact,
    )
except ImportError:  # direct script execution puts this directory on sys.path
    from analyze_pinned_match_logs import (
        AnalysisError, EXPECTED_ARCHIVE_SHA256, EXPECTED_MANIFEST_SHA256,
        iter_parquet_records, sha256_file, validate_artifact,
    )

SCHEMA = "veyra.historical_pvp_wpr_snapshot_readiness.v1"
SEED = "veyra-plan07-actor-component-split-2026-12-08-v1"
SPLITS = (("development", 0, 50), ("model_selection", 50, 65),
          ("calibration", 65, 80), ("untouched_confirmation", 80, 100))
SIDES = {"ally", "enemy"}
MODES = {"solo", "team"}


def number(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def data_of(record: Any) -> dict[str, Any] | None:
    if not isinstance(record, dict) or not isinstance(record.get("d"), dict):
        return None
    return record["d"]


def key_of(v: Any) -> str | None:
    """Type-preserving transient join key; never serialized into receipts."""
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, str):
        return "s:" + v if v.strip() else None
    if isinstance(v, int):
        return "n:" + str(v)
    if isinstance(v, float) and math.isfinite(v) and v.is_integer():
        return "n:" + str(int(v))
    return None


def safe_side(v: Any) -> str:
    return v if isinstance(v, str) and v in SIDES else "other_or_missing"


def outcome_value_category(row: dict[str, Any], key: str) -> str:
    if key not in row:
        return "missing"
    value = row[key]
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean_true" if value else "boolean_false"
    if isinstance(value, str):
        normalized = value.strip().casefold()
        if not normalized:
            return "empty_string"
        if normalized in SIDES:
            return normalized
        if normalized in {"draw", "tie"}:
            return "draw"
        return "other_string"
    if number(value):
        return "number_zero" if value == 0 else "number_nonzero"
    return "other_or_malformed"


def summary_outcome_category(row: dict[str, Any], key: str) -> str:
    """Sanitize summary values without claiming a meaning-to-side mapping."""
    category = outcome_value_category(row, key)
    if category == "ally":
        return "ally_token_unmapped"
    if category == "enemy":
        return "enemy_token_unmapped"
    if category == "draw":
        return "draw_token_unmapped"
    if category == "other_string":
        normalized = str(row.get(key, "")).strip().casefold()
        if normalized in {"unknown", "unavailable", "unspecified", "n/a", "na"}:
            return "unknown_token"
        if normalized in {"win", "won", "victory", "victorious"}:
            return "generic_win_word_unmapped"
        if normalized in {"loss", "lose", "lost", "defeat", "defeated"}:
            return "generic_loss_word_unmapped"
        return "other_string_redacted"
    if category == "other_or_malformed":
        return "malformed_or_unhandled_type"
    return category


def field_state(row: dict[str, Any], key: str) -> str:
    if key not in row:
        return "missing"
    v = row[key]
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "boolean_true" if v else "boolean_false"
    if isinstance(v, str):
        return "empty_string" if not v.strip() else "nonempty_string"
    if number(v):
        return "number_zero" if v == 0 else "number_nonzero"
    return "other_or_malformed"


def side_features(team: Any) -> tuple[dict[str, float] | None, str]:
    roster = team.get("players_by_num") if isinstance(team, dict) else None
    if not isinstance(roster, dict) or not roster:
        return None, "players_missing"
    players = list(roster.values())
    if any(not isinstance(p, dict) for p in players):
        return None, "player_shape_invalid"
    hp = hpmax = shield = resource = resource_max = 0.0
    alive = 0
    resource_ok = True
    for p in players:
        h, hm, sh, al = p.get("hp"), p.get("hp_max"), p.get("shield"), p.get("alive")
        r, rm = p.get("advanced_resource"), p.get("advanced_resource_max")
        if (not number(h) or not number(hm) or hm <= 0 or h < 0 or h > hm
                or not number(sh) or sh < 0 or not isinstance(al, bool)):
            return None, "core_feature_invalid"
        hp += float(h); hpmax += float(hm); shield += float(sh); alive += int(al)
        if not number(r) or not number(rm) or rm <= 0 or r < 0 or r > rm:
            resource_ok = False
        else:
            resource += float(r); resource_max += float(rm)
    result = {
        "hp_fraction": hp / hpmax,
        "alive_fraction": alive / len(players),
        "shield_fraction": shield / hpmax,
        "player_count": float(len(players)),
    }
    if resource_ok and resource_max > 0:
        result["resource_fraction"] = resource / resource_max
    status = "core_complete_resource_complete" if resource_ok else "core_complete_resource_incomplete"
    return result, status


def snapshot_features(state: Any) -> tuple[dict[str, float] | None, str]:
    teams = state.get("teams") if isinstance(state, dict) else None
    if not isinstance(teams, dict):
        return None, "teams_missing"
    ally, a_status = side_features(teams.get("ally"))
    enemy, e_status = side_features(teams.get("enemy"))
    if ally is None or enemy is None:
        return None, "ally_" + a_status + "|enemy_" + e_status
    result: dict[str, float] = {}
    for name in ("hp_fraction", "alive_fraction", "shield_fraction", "resource_fraction", "player_count"):
        if name in ally and name in enemy:
            result["ally_" + name] = ally[name]
            result["enemy_" + name] = enemy[name]
            result[name + "_difference"] = ally[name] - enemy[name]
    status = "core_complete_both_sides_resource_complete" if (
        "resource_fraction" in ally and "resource_fraction" in enemy
    ) else "core_complete_both_sides_resource_incomplete"
    return result, status


class UnionFind:
    def __init__(self):
        self.parent: dict[str, str] = {}
        self.size: dict[str, int] = {}

    def add(self, x: str):
        if x not in self.parent:
            self.parent[x] = x
            self.size[x] = 1

    def find(self, x: str) -> str:
        if self.parent[x] != x:
            self.parent[x] = self.find(self.parent[x])
        return self.parent[x]

    def union(self, a: str, b: str):
        self.add(a); self.add(b)
        a, b = self.find(a), self.find(b)
        if a == b:
            return
        if self.size[a] < self.size[b]:
            a, b = b, a
        self.parent[b] = a
        self.size[a] += self.size[b]


def split_name(component: list[str]) -> str:
    material = SEED + "\n" + "\n".join(sorted(component))
    bucket = int(hashlib.sha256(material.encode("utf-8")).hexdigest()[:8], 16) % 100
    for name, low, high in SPLITS:
        if low <= bucket < high:
            return name
    raise AssertionError("split bucket out of range")


def audit_records(match_records: Iterable[dict[str, Any]],
                  turn_records: Iterable[dict[str, Any]],
                  raw_records: Iterable[dict[str, Any]]) -> dict[str, Any]:
    c: Counter[str] = Counter()
    modes: dict[str, set[str]] = defaultdict(set)
    summary_ids: set[str] = set()
    summary_rows: Counter[str] = Counter()
    summary_states: Counter[str] = Counter()
    summary_modes: dict[str, set[str]] = defaultdict(set)
    session_id_field_states: Counter[str] = Counter()
    session_matches: dict[str, set[str]] = defaultdict(set)
    match_sessions: dict[str, set[str]] = defaultdict(set)
    session_rows_with_valid_match_key: int = 0
    summary_result_categories: Counter[str] = Counter()
    summary_winner_categories: Counter[str] = Counter()
    summary_outcome_categories_by_match: dict[str, dict[str, set[str]]] = defaultdict(
        lambda: {"result": set(), "winner": set()}
    )

    for record in match_records:
        c["match_summary_rows"] += 1
        d = data_of(record)
        if d is None:
            c["match_summary_invalid_data_rows"] += 1
            continue
        session_id_field_states[field_state(d, "sessionId")] += 1
        result_category = summary_outcome_category(d, "result")
        winner_category = summary_outcome_category(d, "winner")
        summary_result_categories[result_category] += 1
        summary_winner_categories[winner_category] += 1
        for field in ("result", "winner", "ended", "lastTurnNo"):
            summary_states[field + "_" + field_state(d, field)] += 1
        mid = key_of(d.get("matchId"))
        if mid is None:
            c["match_summary_missing_match_key_rows"] += 1
            continue
        summary_ids.add(mid); summary_rows[mid] += 1
        session_key = key_of(d.get("sessionId"))
        if session_key is not None:
            session_rows_with_valid_match_key += 1
            session_matches[session_key].add(mid)
            match_sessions[mid].add(session_key)
        mode = d.get("mode")
        modes[mid].add(mode if isinstance(mode, str) and mode in MODES else "other_or_missing")
        summary_modes[mid].add(mode if isinstance(mode, str) and mode in MODES else "other_or_missing")
        summary_outcome_categories_by_match[mid]["result"].add(result_category)
        summary_outcome_categories_by_match[mid]["winner"].add(winner_category)
    c["match_summary_duplicate_match_key_rows"] = sum(n - 1 for n in summary_rows.values() if n > 1)
    summary_result_conflict_keys = sum(
        len(values["result"]) > 1 for values in summary_outcome_categories_by_match.values()
    )
    summary_winner_conflict_keys = sum(
        len(values["winner"]) > 1 for values in summary_outcome_categories_by_match.values()
    )
    summary_any_outcome_conflict_keys = sum(
        len(values["result"]) > 1 or len(values["winner"]) > 1
        for values in summary_outcome_categories_by_match.values()
    )

    terminal: dict[str, set[str]] = defaultdict(set)
    invalid_terminal: set[str] = set()
    terminal_rows: Counter[str] = Counter()
    raw_ids: set[str] = set()
    preterminal: list[tuple[str, dict[str, float]]] = []
    raw_keys: Counter[tuple[str, int]] = Counter()
    signatures: dict[tuple[str, int], set[tuple[tuple[str, float], ...]]] = defaultdict(set)

    for record in raw_records:
        c["raw_rows"] += 1
        d = data_of(record)
        if d is None:
            c["raw_invalid_data_rows"] += 1
            continue
        mid, state = key_of(d.get("matchId")), d.get("state")
        if mid is None:
            c["raw_rows_without_match_key"] += 1
        if not isinstance(state, dict):
            c["raw_rows_without_state_object"] += 1
            continue
        viewer = state.get("viewer")
        if not isinstance(viewer, dict) or not isinstance(viewer.get("is_spectator"), bool):
            c["raw_unknown_perspective_rows"] += 1
            continue
        if not viewer["is_spectator"]:
            c["raw_player_perspective_rows"] += 1
            continue
        c["raw_spectator_rows"] += 1
        if mid is None:
            continue
        raw_ids.add(mid)
        match = state.get("match")
        if not isinstance(match, dict) or not isinstance(match.get("ended"), bool):
            c["raw_invalid_ended_state_rows"] += 1
            continue
        ended = match["ended"]
        turn_no = match.get("turn_no")
        if isinstance(turn_no, int) and not isinstance(turn_no, bool) and turn_no >= 0:
            raw_keys[(mid, turn_no)] += 1
        season = state.get("season_match")
        season = season if isinstance(season, dict) else {}
        winner_category = outcome_value_category(match, "winner_side")
        season_category = outcome_value_category(season, "winner_side")
        c["raw_winner_side_category_" + winner_category] += 1
        c["season_winner_side_category_" + season_category] += 1
        winner_raw, season_raw = match.get("winner_side"), season.get("winner_side")
        winner, season_side = safe_side(winner_raw), safe_side(season_raw)
        if ended:
            c["raw_terminal_rows"] += 1
            terminal_rows[mid] += 1
            if winner not in SIDES:
                c["terminal_missing_or_unknown_winner_side_rows"] += 1
                invalid_terminal.add(mid); continue
            if season_side not in SIDES:
                c["terminal_missing_or_unknown_season_winner_side_rows"] += 1
                invalid_terminal.add(mid); continue
            if winner != season_side:
                c["terminal_winner_field_conflict_rows"] += 1
                invalid_terminal.add(mid); continue
            terminal[mid].add(winner)
        else:
            c["raw_in_progress_rows"] += 1
            if winner_category not in {"missing", "null", "empty_string"} or season_category not in {"missing", "null", "empty_string"}:
                c["in_progress_rows_with_nonempty_winner_side"] += 1
                continue
            features, status = snapshot_features(state)
            c["feature_status_" + status] += 1
            if features is not None:
                preterminal.append((mid, features))
                if isinstance(turn_no, int) and not isinstance(turn_no, bool) and turn_no >= 0:
                    signatures[(mid, turn_no)].add(tuple(sorted(features.items())))

    valid_labels: dict[str, str] = {}
    conflicts = 0
    for mid, sides in terminal.items():
        if mid in invalid_terminal:
            continue
        if len(sides) == 1:
            valid_labels[mid] = next(iter(sides))
        else:
            conflicts += 1
    c["matches_with_conflicting_terminal_winner_sides"] = conflicts
    c["distinct_raw_spectator_matches"] = len(raw_ids)
    c["distinct_matches_with_terminal_rows"] = len(terminal_rows)
    c["distinct_matches_with_valid_terminal_label"] = len(valid_labels)
    c["distinct_matches_with_invalid_terminal_label"] = len(invalid_terminal) + conflicts
    c["distinct_matches_with_multiple_terminal_rows"] = sum(n > 1 for n in terminal_rows.values())
    c["raw_snapshot_duplicate_match_turn_keys"] = sum(n > 1 for n in raw_keys.values())
    c["raw_snapshot_conflicting_feature_keys"] = sum(len(v) > 1 for v in signatures.values())

    row_labels: Counter[str] = Counter()
    feature_rows_by_match: Counter[str] = Counter()
    feature_matches: set[str] = set()
    for mid, _features in preterminal:
        label = valid_labels.get(mid)
        if label is None:
            c["preterminal_rows_without_valid_terminal_label"] += 1
            continue
        c["preterminal_feature_rows_with_same_match_terminal_label"] += 1
        row_labels[label] += 1
        feature_rows_by_match[mid] += 1
        feature_matches.add(mid)
    c["distinct_matches_with_preterminal_feature_and_label"] = len(feature_matches)
    feature_label_matches: Counter[str] = Counter(valid_labels[mid] for mid in feature_matches)
    feature_label_total = sum(feature_label_matches.values())
    feature_label_prevalence = {
        "ally": feature_label_matches["ally"] / feature_label_total if feature_label_total else None,
        "enemy": feature_label_matches["enemy"] / feature_label_total if feature_label_total else None,
        "labelled_feature_match_denominator": feature_label_total,
    }
    c["distinct_matches_with_any_match_summary"] = len(summary_ids & raw_ids)
    c["distinct_labelled_matches_with_match_summary"] = len(set(valid_labels) & summary_ids)
    c["distinct_labelled_matches_without_match_summary"] = len(set(valid_labels) - summary_ids)

    actors_by_match: dict[str, set[str]] = defaultdict(set)
    turn_ids: set[str] = set()
    turn_match_ids: set[str] = set()
    turn_keys: Counter[tuple[str, int, str]] = Counter()
    turn_rows_without_match_key = 0
    turn_rows_without_actor_identity = 0
    turn_rows_without_turn_object = 0
    for record in turn_records:
        c["turn_rows"] += 1
        d = data_of(record)
        if d is None:
            c["turn_invalid_data_rows"] += 1
            continue
        mid, turn = key_of(d.get("matchId")), d.get("turn")
        if mid is None:
            turn_rows_without_match_key += 1
            continue
        if not isinstance(turn, dict):
            turn_rows_without_turn_object += 1
            continue
        turn_match_ids.add(mid)
        side = turn.get("side")
        c["turn_side_ally_rows"] += side == "ally"
        c["turn_side_enemy_rows"] += side == "enemy"
        c["turn_side_other_or_missing_rows"] += side not in SIDES
        user_id = turn.get("userId")
        valid_actor = (isinstance(user_id, (int, float)) and not isinstance(user_id, bool)
                       and math.isfinite(user_id) and user_id > 0 and float(user_id).is_integer())
        turn_no = d.get("turnNo")
        if valid_actor:
            actor = str(int(user_id))
            actors_by_match[mid].add(actor); turn_ids.add(actor)
            if isinstance(turn_no, int) and not isinstance(turn_no, bool) and turn_no >= 0:
                turn_keys[(mid, turn_no, actor)] += 1
        else:
            turn_rows_without_actor_identity += 1
    c["turn_rows_without_match_key"] = turn_rows_without_match_key
    c["turn_rows_without_turn_object"] = turn_rows_without_turn_object
    c["turn_rows_without_actor_identity"] = turn_rows_without_actor_identity
    c["distinct_matches_with_turn_snapshots"] = len(turn_match_ids)
    c["distinct_turn_actor_ids"] = len(turn_ids)
    c["turn_duplicate_match_turn_actor_keys"] = sum(n > 1 for n in turn_keys.values())

    eligible = feature_matches & set(actors_by_match)
    c["distinct_preterminal_labelled_matches_with_actor_identity"] = len(eligible)
    c["distinct_preterminal_labelled_matches_without_actor_identity"] = len(feature_matches - set(actors_by_match))
    c["distinct_eligible_matches_joining_turns"] = len(feature_matches & turn_match_ids)

    uf = UnionFind()
    by_actor: dict[str, set[str]] = defaultdict(set)
    for mid in eligible:
        uf.add(mid)
        for actor in actors_by_match[mid]:
            by_actor[actor].add(mid)
    for linked in by_actor.values():
        ordered = sorted(linked)
        for other in ordered[1:]:
            uf.union(ordered[0], other)
    components: dict[str, list[str]] = defaultdict(list)
    for mid in eligible:
        components[uf.find(mid)].append(mid)
    actor_component_by_match = {
        mid: component_id for component_id, members in components.items() for mid in members
    }
    session_eligible_matches: dict[str, set[str]] = {
        session_key: matches_for_session & eligible
        for session_key, matches_for_session in session_matches.items()
        if matches_for_session & eligible
    }
    eligible_matches_with_session_key = set().union(
        *session_eligible_matches.values()
    ) if session_eligible_matches else set()
    eligible_session_component_sets = {
        session_key: {actor_component_by_match[mid] for mid in matches_for_session}
        for session_key, matches_for_session in session_eligible_matches.items()
    }
    session_union = UnionFind()
    for component_id in components:
        session_union.add(component_id)
    for component_ids in eligible_session_component_sets.values():
        ordered_component_ids = sorted(component_ids)
        for other in ordered_component_ids[1:]:
            session_union.union(ordered_component_ids[0], other)
    session_linked_match_sizes: Counter[str] = Counter()
    for component_id, members in components.items():
        session_linked_match_sizes[session_union.find(component_id)] += len(members)
    session_match_buckets = Counter(
        "1" if len(matches_for_session) == 1 else
        "2_to_5" if len(matches_for_session) <= 5 else
        "6_to_20" if len(matches_for_session) <= 20 else
        "21_to_100" if len(matches_for_session) <= 100 else "101_plus"
        for matches_for_session in session_matches.values()
    )
    eligible_session_match_buckets = Counter(
        "1" if len(matches_for_session) == 1 else
        "2_to_5" if len(matches_for_session) <= 5 else
        "6_to_20" if len(matches_for_session) <= 20 else
        "21_to_100" if len(matches_for_session) <= 100 else "101_plus"
        for matches_for_session in session_eligible_matches.values()
    )
    session_linked_component_count = len(session_linked_match_sizes)
    largest_session_linked_share = (
        max(session_linked_match_sizes.values(), default=0) / len(eligible) if eligible else None
    )
    sizes = [len(v) for v in components.values()]
    buckets = Counter("1" if n == 1 else "2_to_5" if n <= 5 else "6_to_20" if n <= 20
                      else "21_to_100" if n <= 100 else "101_plus" for n in sizes)
    parts = {name: {"components": 0, "matches": 0, "preterminal_feature_rows": 0,
                    "ally_label_matches": 0, "enemy_label_matches": 0}
             for name, _, _ in SPLITS}
    for component in components.values():
        part = split_name(component)
        parts[part]["components"] += 1
        parts[part]["matches"] += len(component)
        parts[part]["preterminal_feature_rows"] += sum(feature_rows_by_match[mid] for mid in component)
        parts[part]["ally_label_matches"] += sum(valid_labels[mid] == "ally" for mid in component)
        parts[part]["enemy_label_matches"] += sum(valid_labels[mid] == "enemy" for mid in component)
    nonempty = all(parts[name]["components"] > 0 for name, _, _ in SPLITS)
    two_each = all(parts[name]["components"] >= 2 for name, _, _ in SPLITS)
    both_labels_each = all(
        parts[name]["ally_label_matches"] > 0 and parts[name]["enemy_label_matches"] > 0
        for name, _, _ in SPLITS
    )
    largest_share = max(sizes, default=0) / len(eligible) if eligible else None
    mode_counts = Counter()
    for mid in feature_matches:
        found = modes.get(mid, set())
        mode_counts[next(iter(found)) if len(found) == 1 else "conflicting" if found else "missing"] += 1
    label_matches = Counter(valid_labels.values())
    total_labelled_matches = sum(label_matches.values())
    label_prevalence = {
        "ally": label_matches["ally"] / total_labelled_matches if total_labelled_matches else None,
        "enemy": label_matches["enemy"] / total_labelled_matches if total_labelled_matches else None,
        "labelled_match_denominator": total_labelled_matches,
    }
    if not nonempty:
        split_feasibility = "insufficient_actor_components_for_four_way_split"
    elif not two_each:
        split_feasibility = "each_partition_requires_at_least_two_actor_components"
    elif not both_labels_each:
        split_feasibility = "one_or_more_partitions_missing_an_outcome_class"
    else:
        split_feasibility = "actor_disjoint_partitions_present_with_both_classes_and_two_components_each"

    return {
        "schema": SCHEMA,
        "status": "descriptive_source_readiness_audit",
        "qualification": "not_assessed",
        "prediction_contract": {
            "status": "not_established",
            "prediction_time": "not_established",
            "target": "same_match_terminal_side",
            "reason": "no_source_supported_prediction_time_or_snapshot_ordering",
            "candidate_feature_condition": "viewer.is_spectator is exactly true and state.match.ended is exactly false",
            "forecast_horizon": "not_established",
            "turn_no_used_as_prediction_time": False,
            "timestamp_used": False,
        },
        "source_scope": {
            "families": ["matches", "raw", "turns"],
            "raw_perspective_used": "spectator_only_for_preterminal_candidate_features; player_perspective_rows_counted_but_excluded",
            "candidate_features": "raw spectator state where state.match.ended is exactly false",
            "label_source": "same-match terminal raw spectator state; state.match.winner_side and state.season_match.winner_side must both be ally/enemy and agree",
            "terminal_snapshots_used_as_features": False,
            "player_perspective_raw_rows_used": False,
            "timestamp_use": "none; raw and turn d.t units/clock basis unverified",
            "logs_used_for_features_or_labels": False,
            "shared_root_identity_used": False,
            "raw_ids_names_or_row_values_emitted": False,
        },
        "counts": {
            "match_summary_rows": c["match_summary_rows"],
            "raw_rows": c["raw_rows"],
            "turn_rows": c["turn_rows"],
            **dict(sorted(c.items())),
            "unique_match_summary_ids": len(summary_ids),
            "duplicate_match_summary_rows": sum(n - 1 for n in summary_rows.values() if n > 1),
            "raw_rows_without_match_key": c["raw_rows_without_match_key"],
            "unique_raw_spectator_match_ids": len(raw_ids),
            "unique_turn_match_ids": len(turn_match_ids),
            "summary_and_raw_match_intersection": len(summary_ids & raw_ids),
            "summary_and_turn_match_intersection": len(summary_ids & turn_match_ids),
            "raw_and_turn_match_intersection": len(raw_ids & turn_match_ids),
            "all_three_family_match_intersection": len(summary_ids & raw_ids & turn_match_ids),
            "actors_observed_in_multiple_matches": sum(1 for matches in by_actor.values() if len(matches) > 1),
        },
        "labelled_match_side_counts": {"ally": label_matches["ally"], "enemy": label_matches["enemy"]},
        "labelled_match_natural_prevalence": label_prevalence,
        "preterminal_feature_labelled_match_side_counts": {
            "ally": feature_label_matches["ally"], "enemy": feature_label_matches["enemy"]
        },
        "preterminal_feature_labelled_match_natural_prevalence": feature_label_prevalence,
        "label_side_candidate_rows": {"ally": row_labels["ally"], "enemy": row_labels["enemy"]},
        "feature_complete_match_mode_counts": dict(sorted(mode_counts.items())),
        "match_summary_outcome_field_states": dict(sorted(summary_states.items())),
        "match_summary_outcome_categories": {
            "result": dict(sorted(summary_result_categories.items())),
            "winner": dict(sorted(summary_winner_categories.items())),
        },
        "match_summary_duplicate_outcome_conflicts": {
            "duplicate_match_keys": sum(n > 1 for n in summary_rows.values()),
            "keys_with_conflicting_result_categories": summary_result_conflict_keys,
            "keys_with_conflicting_winner_categories": summary_winner_conflict_keys,
            "keys_with_any_outcome_category_conflict": summary_any_outcome_conflict_keys,
            "scope": "category_level_only; distinct values inside redacted buckets are intentionally not compared",
        },
        "summary_to_raw_winner_mapping": {
            "status": "not_established",
            "reason": "No source-verified semantic mapping links match-summary result/winner to raw terminal winner_side; nonempty strings and field names do not establish side meaning.",
        },
        "cross_family_consistency": {
            "status": "not_established",
            "summary_and_valid_terminal_raw_matches_available": len(summary_ids & set(valid_labels)),
            "compared_matches": 0,
            "agree": None,
            "disagree": None,
            "unmappable_matches": len(summary_ids & set(valid_labels)),
            "reason": "No source-verified match-summary result/winner mapping is available for comparison with raw terminal winner_side.",
        },
        "match_summary_mode_categories": {
            "unique_match_ids_by_mode_state": {
                key: sum(key in states for states in summary_modes.values())
                for key in sorted({value for states in summary_modes.values() for value in states})
            },
            "unique_match_ids_with_conflicting_mode_categories": sum(len(states) > 1 for states in summary_modes.values()),
        },
        "actor_component_split": {
            "schema": "veyra.wpr.actor_component_split.v1",
            "seed": SEED,
            "algorithm": "union eligible matches sharing any positive numeric turns.d.turn.userId; assign whole components by SHA-256(seed + sorted internal match keys) mod 100",
            "split_ranges": {name: {"start_inclusive": low, "end_exclusive": high} for name, low, high in SPLITS},
            "eligible_matches": len(eligible),
            "component_count": len(components),
            "component_size_buckets": dict(sorted(buckets.items())),
            "largest_component_match_share": largest_share,
            "parts_nonempty": nonempty,
            "each_part_has_at_least_two_components": two_each,
            "each_part_has_both_outcome_classes": both_labels_each,
            "parts": parts,
            "split_feasibility": split_feasibility,
        },
        "session_grouping_candidate": {
            "status": "candidate_grouping_not_validated_as_root" if session_matches else "no_valid_session_keys_observed",
            "field": "matches.d.sessionId",
            "session_id_field_states": dict(sorted(session_id_field_states.items())),
            "match_summary_rows_with_valid_match_key_and_session_key": session_rows_with_valid_match_key,
            "distinct_session_keys": len(session_matches),
            "distinct_matches_with_session_key": len(match_sessions),
            "sessions_linking_multiple_matches": sum(
                len(matches_for_session) > 1 for matches_for_session in session_matches.values()
            ),
            "session_match_count_buckets": dict(sorted(session_match_buckets.items())),
            "matches_with_multiple_session_keys": sum(
                len(session_keys) > 1 for session_keys in match_sessions.values()
            ),
            "eligible_matches_with_session_key": len(eligible_matches_with_session_key),
            "eligible_matches_without_session_key": len(eligible - eligible_matches_with_session_key),
            "eligible_matches_with_multiple_session_keys": sum(
                len(match_sessions.get(mid, set())) > 1 for mid in eligible
            ),
            "eligible_session_count": len(session_eligible_matches),
            "eligible_session_match_count_buckets": dict(sorted(eligible_session_match_buckets.items())),
            "eligible_sessions_linking_multiple_matches": sum(
                len(matches_for_session) > 1 for matches_for_session in session_eligible_matches.values()
            ),
            "eligible_sessions_spanning_multiple_actor_components": sum(
                len(component_ids) > 1 for component_ids in eligible_session_component_sets.values()
            ),
            "actor_component_count_before_session_links": len(components),
            "actor_component_count_after_candidate_session_links": session_linked_component_count,
            "largest_candidate_session_linked_component_match_share": largest_session_linked_share,
            "used_for_partition_assignment": False,
            "root_identity_established": False,
            "reason": "Session co-occurrence is only a candidate grouping relationship. The source contract does not establish that matches sharing sessionId share an initial state or leakage root; ambiguous match-to-session mappings remain visible as counts only.",
        },
        "shared_root_disjointness": {
            "status": "not_established",
            "reason": "No source-supported shared-root/ancestry key was validated. matches.d.sessionId is measured only as an unvalidated candidate grouping field; session co-occurrence and actor/match grouping alone do not prove root independence.",
        },
        "baseline_decision": "not_fit_shared_root_ancestry_unverified",
        "limitations": [
            "This audit establishes join and feature availability only; it does not establish predictive quality or model qualification.",
            "Historical outcomes are observational match outcomes, not optimal-action labels or causal treatment effects.",
            "Numeric source timestamps are not used because their units and clock semantics are unverified.",
            "Actor grouping uses turns.d.turn.userId and may over-join reused service actors or miss identities absent from turn snapshots.",
            "Shared-root ancestry is not established; actor-disjoint components alone are insufficient for confirmatory WPR evaluation.",
            "matches.d.sessionId is only a candidate grouping field; co-occurrence, duplicate or ambiguous mappings do not establish shared initial-state ancestry.",
        ],
    }


def validate_wpr_artifact(artifact_dir: Path):
    paths = validate_artifact(artifact_dir)
    manifest = json.loads((Path(artifact_dir) / "manifest.json").read_text(encoding="utf-8"))
    parquet = manifest.get("parquet")
    if not isinstance(parquet, dict):
        raise AnalysisError("Pinned Parquet family inventory is invalid")
    for family, rows in (("raw", 42_296), ("turns", 492_520)):
        desc = parquet.get(family)
        if not isinstance(desc, dict):
            raise AnalysisError(f"Pinned {family} family descriptor is missing")
        path = Path(artifact_dir) / str(desc.get("path", ""))
        if not path.is_file() or path.stat().st_size != desc.get("bytes"):
            raise AnalysisError(f"Pinned {family} family file is missing or has an unexpected size")
        if desc.get("rows") != rows or sha256_file(path) != desc.get("sha256"):
            raise AnalysisError(f"Pinned {family} family row/hash validation failed")
        paths[family] = path
    return paths, manifest


def analyze_artifact(artifact_dir: Path) -> dict[str, Any]:
    paths, manifest = validate_wpr_artifact(artifact_dir)
    result = audit_records(iter_parquet_records(paths["matches"]),
                           iter_parquet_records(paths["turns"]),
                           iter_parquet_records(paths["raw"]))
    parquet = manifest["parquet"]
    result["source"] = {
        "archive_sha256": EXPECTED_ARCHIVE_SHA256,
        "manifest_sha256": EXPECTED_MANIFEST_SHA256,
        "family_rows": {n: parquet[n]["rows"] for n in ("matches", "raw", "turns")},
        "family_bytes": {n: parquet[n]["bytes"] for n in ("matches", "raw", "turns")},
        "family_sha256": {n: parquet[n]["sha256"] for n in ("matches", "raw", "turns")},
    }
    result["analysis_code_sha256"] = sha256_file(Path(__file__))
    return result


def render_markdown(result: dict[str, Any]) -> str:
    c, split, source = result["counts"], result["actor_component_split"], result.get("source", {})
    lines = [
        "# Pinned historical WPR snapshot readiness audit", "",
        "Schema: " + result["schema"],
        "Status: " + result["status"],
        "Qualification: " + result["qualification"],
        "Prediction contract: " + result["prediction_contract"]["status"],
        "Prediction time: " + result["prediction_contract"]["prediction_time"],
        "Target: " + result["prediction_contract"]["target"],
        "Prediction-time reason: " + result["prediction_contract"]["reason"],
        "Candidate feature condition: " + result["prediction_contract"]["candidate_feature_condition"],
        "Forecast horizon: " + result["prediction_contract"]["forecast_horizon"],
        "Archive SHA-256: " + source.get("archive_sha256", "pending_artifact_validation"),
        "Manifest SHA-256: " + source.get("manifest_sha256", "pending_artifact_validation"),
        "Analysis code SHA-256: " + result.get("analysis_code_sha256", "pending_artifact_validation"),
        "", "## Source joins and eligibility", "",
    ]
    for key in (
        "match_summary_rows", "match_summary_duplicate_match_key_rows",
        "raw_rows", "raw_spectator_rows", "raw_player_perspective_rows",
        "raw_in_progress_rows", "raw_terminal_rows", "distinct_raw_spectator_matches",
        "distinct_matches_with_valid_terminal_label", "preterminal_feature_rows_with_same_match_terminal_label",
        "distinct_matches_with_preterminal_feature_and_label",
        "distinct_preterminal_labelled_matches_with_actor_identity",
        "distinct_preterminal_labelled_matches_without_actor_identity", "distinct_turn_actor_ids",
        "turn_duplicate_match_turn_actor_keys",
    ):
        if key in c:
            lines.append(f"- {key}: {c[key]:,}")
    lines += ["", "## Outcome and snapshot checks", "",
              f"- Labelled matches by terminal side: ally {result['labelled_match_side_counts']['ally']:,}, enemy {result['labelled_match_side_counts']['enemy']:,}.",
              f"- All terminal-label prevalence: ally {result['labelled_match_natural_prevalence']['ally']}, enemy {result['labelled_match_natural_prevalence']['enemy']} (denominator {result['labelled_match_natural_prevalence']['labelled_match_denominator']:,}).",
              f"- Preterminal feature-cohort prevalence: ally {result['preterminal_feature_labelled_match_natural_prevalence']['ally']}, enemy {result['preterminal_feature_labelled_match_natural_prevalence']['enemy']} (denominator {result['preterminal_feature_labelled_match_natural_prevalence']['labelled_feature_match_denominator']:,})."]
    lines += ["", "## Match-summary result/winner categories and cross-family semantics", ""]
    lines.append("- Result categories: " + json.dumps(result["match_summary_outcome_categories"]["result"], sort_keys=True))
    lines.append("- Winner categories: " + json.dumps(result["match_summary_outcome_categories"]["winner"], sort_keys=True))
    for key, value in result["match_summary_duplicate_outcome_conflicts"].items():
        lines.append("- Summary duplicate " + key.replace("_", " ") + ": " + str(value))
    lines.append("- Summary-to-raw winner mapping: " + result["summary_to_raw_winner_mapping"]["status"])
    lines.append("- Summary-to-raw mapping reason: " + result["summary_to_raw_winner_mapping"]["reason"])
    lines.append("- Cross-family consistency: " + result["cross_family_consistency"]["status"])
    lines.append("- Cross-family matches available but not compared: " + str(result["cross_family_consistency"]["unmappable_matches"]))
    lines.append("- Cross-family reason: " + result["cross_family_consistency"]["reason"])
    for key in (
        "terminal_missing_or_unknown_winner_side_rows", "terminal_missing_or_unknown_season_winner_side_rows",
        "terminal_winner_field_conflict_rows", "matches_with_conflicting_terminal_winner_sides",
        "distinct_matches_with_invalid_terminal_label", "in_progress_rows_with_nonempty_winner_side",
        "raw_snapshot_duplicate_match_turn_keys", "raw_snapshot_conflicting_feature_keys",
        "turn_rows_without_actor_identity",
    ):
        if key in c:
            lines.append(f"- {key}: {c[key]:,}")
    session = result["session_grouping_candidate"]
    lines += ["", "## Candidate session grouping (not verified shared-root ancestry)", "",
              f"- Candidate field: {session['field']}",
              f"- Status: {session['status']}",
              f"- Match-summary rows with a valid match/session key: {session['match_summary_rows_with_valid_match_key_and_session_key']:,}",
              f"- Distinct session keys: {session['distinct_session_keys']:,}",
              f"- Distinct matches with a session key: {session['distinct_matches_with_session_key']:,}",
              f"- Session ID field states: {json.dumps(session['session_id_field_states'], sort_keys=True)}",
              f"- Sessions linking multiple matches: {session['sessions_linking_multiple_matches']:,}",
              f"- Session match-count buckets: {json.dumps(session['session_match_count_buckets'], sort_keys=True)}",
              f"- Matches with multiple session keys: {session['matches_with_multiple_session_keys']:,}",
              f"- Eligible matches with/without a session key: {session['eligible_matches_with_session_key']:,}/{session['eligible_matches_without_session_key']:,}",
              f"- Eligible matches with multiple session keys: {session['eligible_matches_with_multiple_session_keys']:,}",
              f"- Eligible sessions linking multiple matches: {session['eligible_sessions_linking_multiple_matches']:,}",
              f"- Eligible session match-count buckets: {json.dumps(session['eligible_session_match_count_buckets'], sort_keys=True)}",
              f"- Eligible sessions spanning multiple actor components: {session['eligible_sessions_spanning_multiple_actor_components']:,}",
              f"- Actor components before/after candidate session links: {session['actor_component_count_before_session_links']:,}/{session['actor_component_count_after_candidate_session_links']:,}",
              f"- Largest session-linked actor component share (diagnostic only): {session['largest_candidate_session_linked_component_match_share']}",
              f"- Used for partition assignment: {session['used_for_partition_assignment']}",
              f"- Root identity established: {session['root_identity_established']}",
              f"- Interpretation: {session['reason']}",
              "", "## Actor-disjoint partition feasibility", "",
              f"- Eligible labelled matches with actor identity: {split['eligible_matches']:,}",
              f"- Actor-connected components: {split['component_count']:,}",
              f"- Largest component share: {split['largest_component_match_share']}",
              f"- At least two components in every partition: {split['each_part_has_at_least_two_components']}",
              f"- Both outcome classes in every partition: {split['each_part_has_both_outcome_classes']}",
              f"- Split feasibility: {split['split_feasibility']}",
              f"- Shared-root independence: {result['shared_root_disjointness']['status']}",
              "", "| Partition | Components | Matches | Ally | Enemy | Pre-terminal feature rows |",
              "|---|---:|---:|---:|---:|---:|"]
    for name, part in split["parts"].items():
        lines.append(f"| {name} | {part['components']:,} | {part['matches']:,} | {part['ally_label_matches']:,} | {part['enemy_label_matches']:,} | {part['preterminal_feature_rows']:,} |")
    lines += ["", "## Decision", "", result["baseline_decision"],
              "", "No model was fitted or qualified by this readiness audit.", "", "## Limitations", ""]
    lines.extend("- " + item for item in result["limitations"])
    lines += ["", "Identifiers, names, raw state values, per-match predictions and identifier hashes are not emitted.", ""]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--markdown", type=Path, required=True)
    args = parser.parse_args()
    result = analyze_artifact(args.artifact_dir)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.markdown.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    args.markdown.write_text(render_markdown(result) + "\n", encoding="utf-8")
    print("Audited pinned WPR snapshots: "
          f"{result['counts'].get('preterminal_feature_rows_with_same_match_terminal_label', 0):,} preterminal feature rows joined to same-match terminal outcomes; aggregate-only.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
