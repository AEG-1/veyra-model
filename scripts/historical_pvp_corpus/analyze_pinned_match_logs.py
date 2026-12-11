#!/usr/bin/env python3
"""Aggregate-only analysis of the pinned historical PvP match/log Parquet.

This reads the original_json column from the already-converted, independently
lineage-verified artifact. Match IDs are transient in-memory join keys and are
never emitted. Event-kind strings are mapped through fixed safe categories;
result and winner values are reduced to presence/type states only.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import hashlib
import hmac
import json
import math
import secrets
from decimal import Decimal, localcontext
from pathlib import Path
from typing import Any, Iterable

try:
    from .summarize_viewer_permission_crosswalk import build_report as build_viewer_permission_report
except ImportError:  # direct script execution from the workflow CLI
    from summarize_viewer_permission_crosswalk import build_report as build_viewer_permission_report

try:
    from .summarize_raw_automation_control_crosswalk import build_report as build_raw_automation_control_report
except ImportError:  # direct script execution from the workflow CLI
    from summarize_raw_automation_control_crosswalk import build_report as build_raw_automation_control_report

EXPECTED_MANIFEST_SHA256 = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
EXPECTED_ARCHIVE_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
SOURCE_RUN_ID = 47816824681
SOURCE_HEAD_SHA = "b517c73391f62faa79464558abb8dbaeb3dc956a"
SOURCE_REPORT_SHA256 = "89bf6f90a07aa06960ae8ab90e6f4644fbf7a4ef6098b712967c7108431812f1"
EXPECTED_ROWS = {"logs": 7_016_751, "matches": 29_756, "raw": 42_296}
ANALYSIS_SCHEMA = "veyra.historical_pvp_match_log_analysis.v4"
SAFE_VERSIONS = {"0.5.2.0", "0.5.3.0"}
SAFE_MODES = {"solo", "team"}

EVENT_KIND_MAP = {
    "attack": "attack", "damage": "damage", "heal": "heal",
    "effect": "effect", 
    "effect_apply": "effect_apply", "effect_applied": "effect_apply",
    "apply_effect": "effect_apply", 
    "effect_tick": "effect_tick", "tick_effect": "effect_tick",
    
    "effect_expire": "effect_expire", "expire_effect": "effect_expire",
    
    "effect_clear": "effect_clear", "clear_effect": "effect_clear",
    "revive": "revive", "death": "death", "shield": "shield",
    "buff": "buff", "debuff": "debuff", "resource": "resource",
    "turn": "turn", "status": "status", "skill": "skill",
    "critical": "critical", "crit": "critical", "counter": "counter",
    "retaliation": "retaliation", "passive": "passive",
}
DELTA_FIELDS = {
    "details_actor_hp": ("details.actor.hp_before", "details.actor.hp_after"),
    "details_target_hp": ("details.target.hp_before", "details.target.hp_after"),
    "details_actor_shield": ("details.actor.shield_before", "details.actor.shield_after"),
    "details_target_shield": ("details.target.shield_before", "details.target.shield_after"),
    "derived_actor_hp": ("derived.aHpBefore", "derived.aHpAfter"),
    "derived_target_hp": ("derived.tHpBefore", "derived.tHpAfter"),
}
NUMERIC_VALUE_FIELDS = {
    "derived_dealt": "derived.dealt",
    "derived_blocked": "derived.blocked",
    "formula_raw_heal": "details.formula.raw_heal",
    "formula_actual_healed": "details.formula.actual_healed",
    "formula_healed": "details.formula.healed",
    "formula_revive_hp": "details.formula.revive_hp",
}
LIFECYCLE_CATEGORIES = ("effect_apply", "effect_tick", "effect_expire", "effect_clear")


class AnalysisError(ValueError):
    """Raised when the pinned artifact or its source rows do not match the contract."""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def is_number(value: Any) -> bool:
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return True
    return isinstance(value, float) and math.isfinite(value)


def exact_integer(value: Any) -> int | None:
    """Accept exact integer values only; never truncate counters or turn numbers."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and math.isfinite(value) and value.is_integer():
        return int(value)
    return None


def path_value(mapping: Any, dotted_path: str) -> tuple[bool, Any]:
    current = mapping
    for segment in dotted_path.split("."):
        if not isinstance(current, dict) or segment not in current:
            return False, None
        current = current[segment]
    return True, current


def safe_version(value: Any) -> str:
    return value if isinstance(value, str) and value in SAFE_VERSIONS else "other_redacted"


def safe_mode(value: Any) -> str:
    return value if isinstance(value, str) and value in SAFE_MODES else "other_redacted"


def event_kind_category(value: Any) -> str:
    if not isinstance(value, str):
        return "other_redacted"
    normalized = value.strip().casefold().replace("-", "_").replace(" ", "_")
    return EVENT_KIND_MAP.get(normalized, "other_redacted")


def kind_field_state(mapping: dict[str, Any], key: str) -> str:
    """Preserve missing, null, empty, malformed and nonempty event-kind states."""
    if key not in mapping:
        return "missing"
    value = mapping[key]
    if value is None:
        return "null"
    if isinstance(value, str):
        return "empty_string" if not value.strip() else "nonempty_string"
    return "non_string_or_malformed"


def opaque_source_token_fingerprint(value: str, key: bytes) -> bytes:
    """Return a process-keyed fingerprint for in-memory distinct counting only."""
    return hmac.new(key, value.encode("utf-8", "surrogatepass"), hashlib.sha256).digest()


def field_state(mapping: Any, dotted_path: str) -> str:
    present, value = path_value(mapping, dotted_path)
    return value_state(value) if present else "missing"


def value_state(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean_true" if value else "boolean_false"
    if is_number(value):
        if value == 0:
            return "number_zero"
        return "number_positive" if value > 0 else "number_negative"
    if isinstance(value, str):
        return "empty_string" if not value.strip() else "nonempty_string"
    if isinstance(value, list):
        return "empty_array" if not value else "nonempty_array"
    if isinstance(value, dict):
        return "empty_object" if not value else "nonempty_object"
    return "other"


def hp_transition_category(
    before_present: bool, before: Any, after_present: bool, after: Any
) -> str:
    """Classify a same-row target HP pair without exposing either numeric value."""
    def state(present: bool, value: Any) -> str:
        if not present:
            return "missing"
        if not is_number(value):
            return "non_numeric"
        if value > 0:
            return "positive"
        if value == 0:
            return "zero"
        return "negative"

    return f"{state(before_present, before)}_to_{state(after_present, after)}"


def delta_bucket(before: Any, after: Any) -> str | None:
    if not is_number(before) or not is_number(after):
        return None
    if isinstance(before, int) and isinstance(after, int):
        # Keep all-integer deltas exact, regardless of their magnitude.
        delta = after - before
    else:
        # JSON floats are finite by is_number(). Use enough decimal precision to
        # retain a small difference beside an arbitrary-precision integer.
        def precision(value: Any) -> int:
            if isinstance(value, int):
                return max(1, math.ceil(value.bit_length() * math.log10(2)))
            decimal_value = Decimal(str(value))
            digits = len(decimal_value.as_tuple().digits)
            exponent = decimal_value.as_tuple().exponent
            return max(1, digits + max(0, exponent))

        with localcontext() as context:
            context.prec = max(50, precision(before) + precision(after) + 20)
            delta = Decimal(str(after)) - Decimal(str(before))
    if delta == 0:
        return "unchanged"
    direction = "decreased" if delta < 0 else "increased"
    magnitude = abs(delta)
    if magnitude < 10:
        band = "1_to_9"
    elif magnitude < 100:
        band = "10_to_99"
    elif magnitude < 1_000:
        band = "100_to_999"
    else:
        band = "1000_plus"
    return f"{direction}_{band}"


def log_count_bucket(count: int) -> str:
    if count == 0:
        return "0"
    if count <= 10:
        return "1_to_10"
    if count <= 100:
        return "11_to_100"
    if count <= 500:
        return "101_to_500"
    return "501_plus"


def new_match_log_stats() -> dict[str, Any]:
    return {
        "logs": 0,
        "last_log_id": None,
        "source_order_nonincreasing_steps": 0,
        "max_turn": None,
        "lifecycle_categories": set(),
        "top_level_death_rows": 0,
        "detail_death_rows": 0,
        "any_death_kind_rows": 0,
        "target_hp_positive_to_zero_rows": 0,
        "any_death_target_hp_positive_to_zero_rows": 0,
        "detail_death_target_hp_positive_to_zero_rows": 0,
        "detail_death_actor_object_rows": 0,
        "detail_death_target_object_rows": 0,
        "detail_death_actor_and_target_object_rows": 0,
        "detail_death_with_exact_log_id_and_turn_rows": 0,
    }


def aggregate_match_log_records(
    match_records: Iterable[dict[str, Any]],
    log_records: Iterable[dict[str, Any]],
) -> dict[str, Any]:
    """Join by match ID internally and emit only safe aggregate metrics."""
    summaries: dict[str, dict[str, Any]] = {}
    summary_cohorts: dict[tuple[str, str], Counter] = defaultdict(Counter)
    duplicate_summary_ids = 0
    summaries_without_match_id = 0

    for record in match_records:
        data = record.get("d") if isinstance(record, dict) else None
        if not isinstance(data, dict):
            raise AnalysisError("Pinned match row has an invalid data object")
        version = safe_version(data.get("ver"))
        mode = safe_mode(data.get("mode"))
        cohort = summary_cohorts[(version, mode)]
        cohort["rows"] += 1

        ended = data.get("ended")
        cohort["ended_true" if ended is True else "ended_false" if ended is False else "ended_other"] += 1
        for label, path in (
            ("result", "result"),
            ("winner", "winner"),
            ("ended_at", "endedAt"),
            ("attack_logs", "attackLogs"),
            ("reward_array", "reward.rewards"),
        ):
            cohort[f"{label}_{field_state(data, path)}"] += 1

        logs_complete = data.get("logsComplete")
        cohort[
            "logs_complete_true"
            if logs_complete is True
            else "logs_complete_false"
            if logs_complete is False
            else "logs_complete_missing_or_other"
        ] += 1

        match_id = data.get("matchId")
        if not isinstance(match_id, str) or not match_id:
            summaries_without_match_id += 1
            continue
        if match_id in summaries:
            duplicate_summary_ids += 1
            continue

        logs_seen = exact_integer(data.get("logsSeen"))
        last_turn = exact_integer(data.get("lastTurnNo"))
        summaries[match_id] = {
            "logs_seen": logs_seen,
            "last_turn": last_turn,
            "ended_state": (
                "ended_true" if data.get("ended") is True
                else "ended_false" if data.get("ended") is False
                else "ended_other"
            ),
            "winner_field_state": field_state(data, "winner"),
            "result_field_state": field_state(data, "result"),
        }

    per_match_logs: dict[str, dict[str, Any]] = {}
    metric_deltas: dict[str, Counter] = {name: Counter() for name in DELTA_FIELDS}
    numeric_states: dict[str, Counter] = {name: Counter() for name in NUMERIC_VALUE_FIELDS}
    top_level_kind_counts: Counter = Counter()
    detail_kind_counts: Counter = Counter()
    formula_effect_types: Counter = Counter()
    death_row_evidence: Counter = Counter()
    target_hp_transition_states: Counter = Counter()
    top_level_kind_states: Counter = Counter()
    details_field_shapes: Counter = Counter()
    detail_kind_states: Counter = Counter()
    top_level_kind_tokens: dict[str, set[bytes]] = defaultdict(set)
    detail_kind_tokens: dict[str, set[bytes]] = defaultdict(set)
    source_token_fingerprint_key = secrets.token_bytes(32)
    logs_without_match_id = 0
    total_log_records = 0

    for record in log_records:
        total_log_records += 1
        data = record.get("d") if isinstance(record, dict) else None
        if not isinstance(data, dict):
            raise AnalysisError("Pinned log row has an invalid data object")

        match_id = data.get("matchId")
        if not isinstance(match_id, str) or not match_id:
            logs_without_match_id += 1
            match_stats = None
        else:
            match_stats = per_match_logs.setdefault(match_id, new_match_log_stats())
            match_stats["logs"] += 1

        log_id = exact_integer(data.get("logId"))
        turn_no = exact_integer(data.get("turnNo"))
        if match_stats is not None:
            if log_id is not None:
                if match_stats["last_log_id"] is not None and log_id <= match_stats["last_log_id"]:
                    match_stats["source_order_nonincreasing_steps"] += 1
                match_stats["last_log_id"] = log_id
            if turn_no is not None:
                if match_stats["max_turn"] is None or turn_no > match_stats["max_turn"]:
                    match_stats["max_turn"] = turn_no

        top_kind_state = kind_field_state(data, "kind")
        top_level_kind_states[top_kind_state] += 1
        top_level_is_death = False
        if top_kind_state == "nonempty_string":
            raw_kind = data["kind"]
            category = event_kind_category(raw_kind)
            top_level_is_death = category == "death"
            top_level_kind_counts[category] += 1
            top_level_kind_tokens[category].add(
                opaque_source_token_fingerprint(raw_kind, source_token_fingerprint_key)
            )

        if "details" not in data:
            details_shape = "missing"
        elif data["details"] is None:
            details_shape = "null"
        elif isinstance(data["details"], dict):
            details_shape = "object"
        else:
            details_shape = "other"
        details_field_shapes[details_shape] += 1

        details = data.get("details")
        detail_is_death = False
        actor_is_object = False
        target_is_object = False
        if isinstance(details, dict):
            detail_kind_state = kind_field_state(details, "kind")
            detail_kind_states[detail_kind_state] += 1
            if detail_kind_state == "nonempty_string":
                raw_detail_kind = details["kind"]
                detail_category = event_kind_category(raw_detail_kind)
                detail_is_death = detail_category == "death"
                detail_kind_counts[detail_category] += 1
                detail_kind_tokens[detail_category].add(
                    opaque_source_token_fingerprint(raw_detail_kind, source_token_fingerprint_key)
                )
                if match_stats is not None and detail_category in LIFECYCLE_CATEGORIES:
                    match_stats["lifecycle_categories"].add(detail_category)
            formula = details.get("formula")
            if isinstance(formula, dict) and "effect" in formula:
                formula_effect_types[value_state(formula["effect"])] += 1

        actor_is_object = isinstance(details, dict) and isinstance(details.get("actor"), dict)
        target_is_object = isinstance(details, dict) and isinstance(details.get("target"), dict)
        before_present, target_hp_before = path_value(details, "target.hp_before")
        after_present, target_hp_after = path_value(details, "target.hp_after")
        hp_state = hp_transition_category(
            before_present, target_hp_before, after_present, target_hp_after
        )
        target_hp_positive_to_zero = hp_state == "positive_to_zero"
        target_hp_transition_states[hp_state] += 1

        is_any_death = top_level_is_death or detail_is_death
        if top_level_is_death:
            death_row_evidence["top_level_death_rows"] += 1
        if detail_is_death:
            death_row_evidence["detail_death_rows"] += 1
            death_row_evidence["detail_death_rows_with_actor_object"] += int(actor_is_object)
            death_row_evidence["detail_death_rows_with_target_object"] += int(target_is_object)
            death_row_evidence["detail_death_rows_with_actor_and_target_objects"] += int(
                actor_is_object and target_is_object
            )
            death_row_evidence["detail_death_rows_with_exact_log_id_and_turn"] += int(
                log_id is not None and turn_no is not None
            )
            death_row_evidence["detail_death_rows_with_target_hp_positive_to_zero"] += int(
                target_hp_positive_to_zero
            )
        if is_any_death:
            death_row_evidence["any_death_kind_rows"] += 1
            death_row_evidence["any_death_kind_rows_with_target_hp_positive_to_zero"] += int(
                target_hp_positive_to_zero
            )
        if target_hp_positive_to_zero:
            death_row_evidence["target_hp_positive_to_zero_rows"] += 1

        if match_stats is not None:
            match_stats["top_level_death_rows"] += int(top_level_is_death)
            match_stats["detail_death_rows"] += int(detail_is_death)
            match_stats["any_death_kind_rows"] += int(is_any_death)
            match_stats["target_hp_positive_to_zero_rows"] += int(target_hp_positive_to_zero)
            match_stats["any_death_target_hp_positive_to_zero_rows"] += int(
                is_any_death and target_hp_positive_to_zero
            )
            match_stats["detail_death_target_hp_positive_to_zero_rows"] += int(
                detail_is_death and target_hp_positive_to_zero
            )
            match_stats["detail_death_actor_object_rows"] += int(detail_is_death and actor_is_object)
            match_stats["detail_death_target_object_rows"] += int(detail_is_death and target_is_object)
            match_stats["detail_death_actor_and_target_object_rows"] += int(
                detail_is_death and actor_is_object and target_is_object
            )
            match_stats["detail_death_with_exact_log_id_and_turn_rows"] += int(
                detail_is_death and log_id is not None and turn_no is not None
            )

        for metric_name, (before_path, after_path) in DELTA_FIELDS.items():
            before_present, before = path_value(data, before_path)
            after_present, after = path_value(data, after_path)
            if before_present and after_present:
                bucket = delta_bucket(before, after)
                if bucket is not None:
                    metric_deltas[metric_name][bucket] += 1

        for metric_name, dotted_path in NUMERIC_VALUE_FIELDS.items():
            present, value = path_value(data, dotted_path)
            if present:
                numeric_states[metric_name][value_state(value)] += 1

    logs_per_match: Counter = Counter()
    logs_seen_comparison: Counter = Counter()
    last_turn_comparison: Counter = Counter()
    summaries_without_logs = 0
    matches_with_lifecycle: Counter = Counter()
    matches_with_apply_and_tick = 0
    summary_matches_with_top_level_death = 0
    summary_matches_with_detail_death = 0
    summary_matches_with_any_death_event = 0
    summary_matches_with_target_hp_positive_to_zero = 0
    summary_matches_with_death_and_target_hp_positive_to_zero = 0
    summary_matches_with_detail_death_and_target_hp_positive_to_zero = 0
    detail_death_by_ended_state: Counter = Counter()
    detail_death_by_winner_field_state: Counter = Counter()
    detail_death_by_result_field_state: Counter = Counter()
    death_target_zero_by_ended_state: Counter = Counter()
    detail_death_target_zero_by_ended_state: Counter = Counter()

    for match_id, summary in summaries.items():
        stats = per_match_logs.get(match_id)
        if stats is None:
            actual_logs = 0
            actual_max_turn = None
            summaries_without_logs += 1
        else:
            actual_logs = stats["logs"]
            actual_max_turn = stats["max_turn"]
            for category in LIFECYCLE_CATEGORIES:
                if category in stats["lifecycle_categories"]:
                    matches_with_lifecycle[category] += 1
            if "effect_apply" in stats["lifecycle_categories"] and "effect_tick" in stats["lifecycle_categories"]:
                matches_with_apply_and_tick += 1

        if stats is not None:
            has_top_death = stats["top_level_death_rows"] > 0
            has_detail_death = stats["detail_death_rows"] > 0
            has_any_death = stats["any_death_kind_rows"] > 0
            has_target_zero = stats["target_hp_positive_to_zero_rows"] > 0
            has_death_target_zero = stats["any_death_target_hp_positive_to_zero_rows"] > 0
            has_detail_death_target_zero = stats["detail_death_target_hp_positive_to_zero_rows"] > 0
            summary_matches_with_top_level_death += int(has_top_death)
            summary_matches_with_detail_death += int(has_detail_death)
            summary_matches_with_any_death_event += int(has_any_death)
            summary_matches_with_target_hp_positive_to_zero += int(has_target_zero)
            summary_matches_with_death_and_target_hp_positive_to_zero += int(has_death_target_zero)
            summary_matches_with_detail_death_and_target_hp_positive_to_zero += int(
                has_detail_death_target_zero
            )
            if has_detail_death:
                detail_death_by_ended_state[summary["ended_state"]] += 1
                detail_death_by_winner_field_state[summary["winner_field_state"]] += 1
                detail_death_by_result_field_state[summary["result_field_state"]] += 1
            if has_death_target_zero:
                death_target_zero_by_ended_state[summary["ended_state"]] += 1
            if has_detail_death_target_zero:
                detail_death_target_zero_by_ended_state[summary["ended_state"]] += 1

        logs_per_match[log_count_bucket(actual_logs)] += 1
        expected_logs = summary["logs_seen"]
        if expected_logs is None:
            logs_seen_comparison["missing_or_non_numeric"] += 1
        elif actual_logs == expected_logs:
            logs_seen_comparison["equal"] += 1
        elif actual_logs < expected_logs:
            logs_seen_comparison["actual_fewer_than_logsSeen"] += 1
        else:
            logs_seen_comparison["actual_more_than_logsSeen"] += 1

        expected_turn = summary["last_turn"]
        if expected_turn is None or actual_max_turn is None:
            last_turn_comparison["missing_or_non_numeric"] += 1
        elif actual_max_turn == expected_turn:
            last_turn_comparison["equal"] += 1
        elif actual_max_turn < expected_turn:
            last_turn_comparison["actual_max_turn_lower"] += 1
        else:
            last_turn_comparison["actual_max_turn_higher"] += 1

    summary_ids = set(summaries)
    log_ids = set(per_match_logs)
    nonincreasing_steps = sum(stats["source_order_nonincreasing_steps"] for stats in per_match_logs.values())
    nonincreasing_matches = sum(
        1 for stats in per_match_logs.values() if stats["source_order_nonincreasing_steps"]
    )
    log_matches_with_top_level_death = sum(
        1 for stats in per_match_logs.values() if stats["top_level_death_rows"]
    )
    log_matches_with_detail_death = sum(
        1 for stats in per_match_logs.values() if stats["detail_death_rows"]
    )
    log_matches_with_any_death_event = sum(
        1 for stats in per_match_logs.values() if stats["any_death_kind_rows"]
    )
    log_matches_with_death_and_target_hp_positive_to_zero = sum(
        1 for stats in per_match_logs.values()
        if stats["any_death_target_hp_positive_to_zero_rows"]
    )
    death_event_matches_without_summary = sum(
        1 for match_id, stats in per_match_logs.items()
        if match_id not in summaries and stats["any_death_kind_rows"]
    )

    def serialize_counter(counter: Counter) -> dict[str, int]:
        return {key: int(counter[key]) for key in sorted(counter)}

    serialized_cohorts = {
        f"{version}|{mode}": serialize_counter(counts)
        for (version, mode), counts in sorted(summary_cohorts.items())
    }
    event_categories = sorted(set(EVENT_KIND_MAP.values()) | {"other_redacted"})
    top_level_distinct_tokens = {
        category: len(top_level_kind_tokens.get(category, set()))
        for category in event_categories
    }
    detail_distinct_tokens = {
        category: len(detail_kind_tokens.get(category, set()))
        for category in event_categories
    }
    top_level_nonempty = top_level_kind_states.get("nonempty_string", 0)
    detail_nonempty = detail_kind_states.get("nonempty_string", 0)
    details_object_rows = details_field_shapes.get("object", 0)
    top_level_distinct_total = sum(len(values) for values in top_level_kind_tokens.values())
    detail_distinct_total = sum(len(values) for values in detail_kind_tokens.values())
    if sum(top_level_kind_states.values()) != total_log_records:
        raise AnalysisError("Top-level event-kind state counts do not reconcile to log rows")
    if sum(top_level_kind_counts.values()) != top_level_nonempty:
        raise AnalysisError("Top-level event-kind categories do not reconcile to nonempty strings")
    if sum(details_field_shapes.values()) != total_log_records:
        raise AnalysisError("Details field-shape counts do not reconcile to log rows")
    if sum(detail_kind_states.values()) != details_object_rows:
        raise AnalysisError("Detail-kind state counts do not reconcile to object-valued details")
    if sum(detail_kind_counts.values()) != detail_nonempty:
        raise AnalysisError("Detail-kind categories do not reconcile to nonempty strings")
    if sum(target_hp_transition_states.values()) != total_log_records:
        raise AnalysisError("Target HP transition states do not reconcile to combat-log rows")
    event_kind_signature_coverage = {
        "top_level_d_kind": {
            "denominator": total_log_records,
            "state_counts": serialize_counter(top_level_kind_states),
            "category_occurrence_counts": serialize_counter(top_level_kind_counts),
            "distinct_source_tokens_by_category": top_level_distinct_tokens,
            "distinct_nonempty_source_tokens": sum(top_level_distinct_tokens.values()),
            "distinct_unknown_source_tokens": top_level_distinct_tokens["other_redacted"],
            "state_counts_reconcile_to_denominator": sum(top_level_kind_states.values()) == total_log_records,
            "category_occurrences_reconcile_to_nonempty_strings": sum(top_level_kind_counts.values()) == top_level_nonempty,
            "distinct_token_counts_reconcile": sum(top_level_distinct_tokens.values()) == top_level_distinct_total,
        },
        "details_field_shape": {
            "denominator": total_log_records,
            "shape_counts": serialize_counter(details_field_shapes),
            "shape_counts_reconcile_to_denominator": sum(details_field_shapes.values()) == total_log_records,
        },
        "details_kind": {
            "denominator": details_object_rows,
            "state_counts": serialize_counter(detail_kind_states),
            "category_occurrence_counts": serialize_counter(detail_kind_counts),
            "distinct_source_tokens_by_category": detail_distinct_tokens,
            "distinct_nonempty_source_tokens": sum(detail_distinct_tokens.values()),
            "distinct_unknown_source_tokens": detail_distinct_tokens["other_redacted"],
            "state_counts_reconcile_to_denominator": sum(detail_kind_states.values()) == details_object_rows,
            "category_occurrences_reconcile_to_nonempty_strings": sum(detail_kind_counts.values()) == detail_nonempty,
            "distinct_token_counts_reconcile": sum(detail_distinct_tokens.values()) == detail_distinct_total,
        },
        "raw_source_tokens_emitted": False,
        "stable_unsalted_token_hashes_emitted": False,
    }
    return {
        "schema": ANALYSIS_SCHEMA,
        "source": {
            "workflow_run_id": SOURCE_RUN_ID,
            "parser_head_sha": SOURCE_HEAD_SHA,
            "archive_sha256": EXPECTED_ARCHIVE_SHA256,
            "manifest_sha256": EXPECTED_MANIFEST_SHA256,
            "coverage_report_sha256": SOURCE_REPORT_SHA256,
        },
        "scope": {
            "families": ["matches", "logs", "raw"],
            "rows_are_aggregated_only": True,
            "raw_values_emitted": False,
            "match_ids_emitted": False,
            "participant_values_emitted": False,
            "event_kind_values_emitted": False,
            "event_kind_categories_are_allowlisted": True,
            "phase2_acceptance": False,
            "public_release_authorization": False,
        },
        "counts": {
            "match_summary_rows": sum(c["rows"] for c in summary_cohorts.values()),
            "unique_match_ids_in_summaries": len(summaries),
            "duplicate_match_id_summaries": duplicate_summary_ids,
            "summaries_without_match_id": summaries_without_match_id,
            "combat_log_rows": total_log_records,
            "log_rows_without_match_id": logs_without_match_id,
            "unique_match_ids_in_logs": len(per_match_logs),
            "match_ids_present_in_both_families": len(log_ids & summary_ids),
            "log_match_ids_without_summary": len(log_ids - summary_ids),
            "summaries_without_logs": summaries_without_logs,
        },
        "match_cohorts": serialized_cohorts,
        "per_match_reconciliation": {
            "logs_seen_vs_actual_log_rows": serialize_counter(logs_seen_comparison),
            "last_turn_no_vs_max_log_turn": serialize_counter(last_turn_comparison),
            "actual_logs_per_match_buckets": serialize_counter(logs_per_match),
            "log_id_source_order": {
                "matches_with_any_nonincreasing_step": nonincreasing_matches,
                "nonincreasing_steps_total": nonincreasing_steps,
                "note": "Source-row order only; this does not establish server ordering semantics.",
            },
        },
        "event_kind_categories": {
            "top_level_d_kind": serialize_counter(top_level_kind_counts),
            "details_kind": serialize_counter(detail_kind_counts),
            "values_not_in_fixed_allowlist_are_redacted": True,
        },
        "event_kind_signature_coverage": event_kind_signature_coverage,
        "effect_lifecycle_cooccurrence": {
            "detail_kind_rows_by_category": {
                category: int(detail_kind_counts.get(category, 0))
                for category in LIFECYCLE_CATEGORIES
            },
            "matches_with_any_category": {
                category: int(matches_with_lifecycle.get(category, 0))
                for category in LIFECYCLE_CATEGORIES
            },
            "matches_with_both_apply_and_tick": matches_with_apply_and_tick,
            "note": "Category co-occurrence only; no effect identity or same-effect lifecycle is inferred.",
        },
        "death_event_hp_evidence": {
            "log_row_denominator": total_log_records,
            "row_counts": {
                **serialize_counter(death_row_evidence),
                "target_hp_positive_to_zero_rows": death_row_evidence.get(
                    "target_hp_positive_to_zero_rows", 0
                ),
            },
            "target_hp_transition_state_counts": serialize_counter(target_hp_transition_states),
            "target_hp_transition_states_reconcile_to_log_rows": (
                sum(target_hp_transition_states.values()) == total_log_records
            ),
            "summary_match_denominator": len(summaries),
            "log_match_denominator": len(per_match_logs),
            "log_matches_with_top_level_death": log_matches_with_top_level_death,
            "log_matches_with_detail_death": log_matches_with_detail_death,
            "log_matches_with_any_death_event": log_matches_with_any_death_event,
            "log_matches_with_death_and_target_hp_positive_to_zero": (
                log_matches_with_death_and_target_hp_positive_to_zero
            ),
            "death_event_matches_without_summary": death_event_matches_without_summary,
            "summary_matches_with_top_level_death": summary_matches_with_top_level_death,
            "summary_matches_with_detail_death": summary_matches_with_detail_death,
            "summary_matches_with_any_death_event": summary_matches_with_any_death_event,
            "summary_matches_with_target_hp_positive_to_zero": (
                summary_matches_with_target_hp_positive_to_zero
            ),
            "summary_matches_with_death_and_target_hp_positive_to_zero": (
                summary_matches_with_death_and_target_hp_positive_to_zero
            ),
            "summary_matches_with_detail_death_and_target_hp_positive_to_zero": (
                summary_matches_with_detail_death_and_target_hp_positive_to_zero
            ),
            "detail_death_by_ended_state": serialize_counter(detail_death_by_ended_state),
            "detail_death_by_winner_field_state": serialize_counter(detail_death_by_winner_field_state),
            "detail_death_by_result_field_state": serialize_counter(detail_death_by_result_field_state),
            "death_and_target_hp_positive_to_zero_by_ended_state": (
                serialize_counter(death_target_zero_by_ended_state)
            ),
            "detail_death_and_target_hp_positive_to_zero_by_ended_state": (
                serialize_counter(detail_death_target_zero_by_ended_state)
            ),
            "limitations": [
                "Same-row event kind and target HP pair are co-observations only; they do not prove the death event caused the HP transition.",
                "Actor/target object presence does not authenticate participant identity, side, owner, or current viewer.",
                "logId and turnNo are exact source fields but their sequence, units, chronology, and ownership are not established by this aggregate.",
                "Match winner/result are represented only as field-presence/type states; no values or participant identities are emitted.",
                "Rows without both numeric target HP fields remain in the denominator as missing or non-numeric state pairs.",
            ],
        },
        "numeric_state_transitions": {
            name: serialize_counter(counts)
            for name, counts in sorted(metric_deltas.items())
        },
        "formula_value_states": {
            name: serialize_counter(counts)
            for name, counts in sorted(numeric_states.items())
        },
        "formula_effect_value_types": serialize_counter(formula_effect_types),
        "limitations": [
            "Match IDs are transient join keys and are never serialized.",
            "Event-kind strings are mapped to fixed safe categories; result and winner values are represented only by presence/type states.",
            "HP/shield deltas are binned and raw values are never emitted.",
            "Log-ID monotonicity is measured in source-row order and does not establish canonical cursor semantics.",
            "Lifecycle output is category co-occurrence only and does not bind apply/tick/expire/clear to the same effect identity.",
            "This is descriptive evidence only, not privacy clearance, WP-A acceptance, or publication authorization.",
        ],
    }


def validate_artifact(artifact_dir: Path) -> dict[str, Path]:
    artifact_dir = Path(artifact_dir)
    manifest_path = artifact_dir / "manifest.json"
    if not manifest_path.is_file() or sha256_file(manifest_path) != EXPECTED_MANIFEST_SHA256:
        raise AnalysisError("Pinned Parquet manifest identity mismatch")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise AnalysisError("Pinned Parquet manifest is invalid") from error
    archive_metadata = manifest.get("archive")
    if not isinstance(archive_metadata, dict):
        raise AnalysisError("Pinned source archive metadata is invalid")
    observed_archive_sha256 = archive_metadata.get("sha256")
    if observed_archive_sha256 != EXPECTED_ARCHIVE_SHA256:
        # The source archive digest is public provenance metadata, not a row value.
        # Include a bounded diagnostic so an artifact/schema mismatch is actionable.
        safe_observed_sha256 = (
            observed_archive_sha256
            if isinstance(observed_archive_sha256, str)
            and len(observed_archive_sha256) == 64
            and all(character in "0123456789abcdef" for character in observed_archive_sha256)
            else f"<{type(observed_archive_sha256).__name__}>"
        )
        raise AnalysisError(
            "Pinned source archive identity mismatch "
            f"(observed_sha256={safe_observed_sha256}; "
            f"expected_sha256={EXPECTED_ARCHIVE_SHA256})"
        )

    paths: dict[str, Path] = {}
    parquet_meta = manifest.get("parquet")
    if not isinstance(parquet_meta, dict):
        raise AnalysisError("Pinned Parquet family inventory is invalid")
    for family, expected_rows in EXPECTED_ROWS.items():
        descriptor = parquet_meta.get(family)
        if not isinstance(descriptor, dict):
            raise AnalysisError("Pinned Parquet family descriptor is missing")
        path = artifact_dir / str(descriptor.get("path", ""))
        if not path.is_file():
            raise AnalysisError("Pinned Parquet family file is missing")
        if path.stat().st_size != descriptor.get("bytes"):
            raise AnalysisError("Pinned Parquet family size mismatch")
        if descriptor.get("rows") != expected_rows:
            raise AnalysisError("Pinned Parquet family row count mismatch")
        if sha256_file(path) != descriptor.get("sha256"):
            raise AnalysisError("Pinned Parquet family content hash mismatch")
        paths[family] = path
    return paths


def iter_parquet_records(path: Path):
    try:
        import pyarrow.parquet as pq
    except ImportError as error:
        raise AnalysisError("Pinned PyArrow dependency is unavailable") from error
    parquet = pq.ParquetFile(path)
    if "original_json" not in parquet.schema_arrow.names:
        raise AnalysisError("Pinned Parquet original_json column is missing")
    rows = 0
    for batch in parquet.iter_batches(batch_size=8192, columns=["original_json"]):
        for raw_json in batch.column(0).to_pylist():
            if not isinstance(raw_json, str):
                raise AnalysisError("Pinned Parquet source row is not a string")
            try:
                record = json.loads(raw_json)
            except json.JSONDecodeError as error:
                raise AnalysisError("Pinned Parquet source row is invalid JSON") from error
            if not isinstance(record, dict):
                raise AnalysisError("Pinned Parquet source row is not a JSON object")
            rows += 1
            yield record
    if rows != parquet.metadata.num_rows:
        raise AnalysisError("Pinned Parquet physical row count changed during analysis")


def render_markdown(result: dict[str, Any]) -> str:
    counts = result["counts"]
    lines = [
        "# Pinned historical match/log analysis",
        "",
        "Aggregate-only descriptive report. No raw source values or identifiers are emitted.",
        "",
        f"- Source run: {result['source']['workflow_run_id']}",
        f"- Match summaries: {counts['match_summary_rows']:,}",
        f"- Combat logs: {counts['combat_log_rows']:,}",
        f"- Match IDs present in both families: {counts['match_ids_present_in_both_families']:,}",
        f"- Log match IDs without a summary: {counts['log_match_ids_without_summary']:,}",
        f"- Summaries without logs: {counts['summaries_without_logs']:,}",
        "",
        "## Match cohorts",
        "",
        "| Safe version/mode cohort | Rows | Ended true | Ended false | Result nonempty | Winner nonempty | Ended-at nonempty | Logs-complete true | Logs-complete false |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for cohort, values in sorted(result["match_cohorts"].items()):
        lines.append(
            f"| {cohort} | {values.get('rows', 0):,} | "
            f"{values.get('ended_true', 0):,} | {values.get('ended_false', 0):,} | "
            f"{values.get('result_nonempty_string', 0):,} | "
            f"{values.get('winner_nonempty_string', 0):,} | "
            f"{values.get('ended_at_number_positive', 0):,} | "
            f"{values.get('logs_complete_true', 0):,} | "
            f"{values.get('logs_complete_false', 0):,} |"
        )
    lines.extend(["", "## Per-match reconciliation", ""])
    for key, values in result["per_match_reconciliation"].items():
        lines.append(f"### {key.replace('_', ' ').title()}")
        lines.append("")
        for metric, count in values.items():
            lines.append(f"- {metric}: {count}")
        lines.append("")
    lines.extend(["## Safe event-kind categories", ""])
    for family, values in result["event_kind_categories"].items():
        lines.append(f"### {family.replace('_', ' ').title()}")
        lines.append("")
        if isinstance(values, dict):
            lines.extend(f"- {category}: {count:,}" for category, count in sorted(values.items()))
        else:
            lines.append(f"- {values}")
        lines.append("")
    signature_coverage = result.get("event_kind_signature_coverage", {})
    lines.extend(["## Event-kind state and distinct-signature coverage", ""])
    for scope in ("top_level_d_kind", "details_kind"):
        values = signature_coverage.get(scope, {})
        lines.append(f"### {scope.replace('_', ' ').title()} (denominator: {values.get('denominator', 0):,})")
        lines.append("")
        lines.append("**Field states**")
        state_counts = values.get("state_counts", {})
        lines.extend(f"- {state}: {count:,}" for state, count in sorted(state_counts.items()))
        lines.append("")
        lines.append("**Safe category occurrences**")
        category_counts = values.get("category_occurrence_counts", {})
        lines.extend(f"- {category}: {count:,}" for category, count in sorted(category_counts.items()))
        lines.append("")
        lines.append("**Distinct source-token counts (raw tokens withheld)**")
        distinct_counts = values.get("distinct_source_tokens_by_category", {})
        lines.extend(f"- {category}: {count:,}" for category, count in sorted(distinct_counts.items()))
        lines.append(f"- Distinct unknown tokens redacted: {values.get('distinct_unknown_source_tokens', 0):,}")
        lines.append(f"- State denominator reconciled: {values.get('state_counts_reconcile_to_denominator', False)}")
        lines.append(f"- Category occurrences reconciled: {values.get('category_occurrences_reconcile_to_nonempty_strings', False)}")
        lines.append("")
    shape = signature_coverage.get("details_field_shape", {})
    lines.append(f"### Details field shape (denominator: {shape.get('denominator', 0):,})")
    lines.append("")
    for state, count in sorted(shape.get("shape_counts", {}).items()):
        lines.append(f"- {state}: {count:,}")
    lines.append(f"- Shape denominator reconciled: {shape.get('shape_counts_reconcile_to_denominator', False)}")
    lines.append("")
    viewer = result.get("viewer_permission_cross_tab")
    if isinstance(viewer, dict):
        denominators = viewer.get("denominators", {})
        lines.extend(["", "## Raw viewer permission co-occurrence", ""])
        lines.extend([
            f"- Raw snapshot rows: {denominators.get('allRawSnapshots', 0):,}",
            f"- Player-perspective rows: {denominators.get('playerPerspectiveSnapshots', 0):,}",
            f"- Spectator-perspective rows: {denominators.get('spectatorPerspectiveSnapshots', 0):,}",
            "",
            "| Perspective | Viewer side | Snapshots |",
            "|---|---|---:|",
        ])
        for row in viewer.get("byPerspectiveAndSide", []):
            lines.append(f"| {row['perspective']} | {row['viewerSide']} | {row['snapshots']:,} |")
        lines.extend([
            "",
            "| Perspective | Viewer side | Party leader | Can act | Can toggle auto | Snapshots |",
            "|---|---|---:|---:|---:|---:|",
        ])
        for row in viewer.get("permissionTuples", []):
            lines.append(
                f"| {row['perspective']} | {row['viewerSide']} | "
                f"{str(row['isPartyLeader']).lower()} | {str(row['canAct']).lower()} | "
                f"{str(row['canToggleAuto']).lower()} | {row['snapshots']:,} |"
            )
        lines.extend(["", "Raw viewer flags are observational counts, not authenticated identity or server permission.", ""])
    automation = result.get("raw_automation_control_cross_tab")
    if isinstance(automation, dict):
        denominators = automation.get("denominators", {})
        lines.extend([
            "",
            "## Raw match automation settings vs viewer controls",
            "",
            f"- Raw snapshot rows: {denominators.get('allRawSnapshots', 0):,}",
            f"- Player-perspective rows: {denominators.get('playerPerspectiveSnapshots', 0):,}",
            f"- Spectator-perspective rows: {denominators.get('spectatorPerspectiveSnapshots', 0):,}",
            "",
            "| Perspective | Side | Leader | Can act | Can toggle | Auto play | Party auto | Fast enemy | Solo mode shape | Caravan auto state | Fully player controlled | Snapshots |",
            "|---|---|---:|---:|---:|---:|---:|---:|---|---|---:|---:|",
        ])
        for row in automation.get("crossTab", []):
            lines.append(
                f"| {row['perspective']} | {row['viewerSide']} | "
                f"{str(row['isPartyLeader']).lower()} | {str(row['canAct']).lower()} | "
                f"{str(row['canToggleAuto']).lower()} | {str(row['autoPlay']).lower()} | "
                f"{str(row['partyAutoPlay']).lower()} | {str(row['fastEnemyTurns']).lower()} | "
                f"{row['soloControlModeState']} | {row['caravanAutoPlayState']} | "
                f"{str(row['fullyPlayerControlled']).lower()} | {row['snapshots']:,} |"
            )
        lines.extend([
            "",
            "Match-level settings are state observations, not evidence that the snapshot viewer set or controls them. "
            "Missing caravan autoplay remains distinct from explicit false; solo-control mode values are withheld.",
            "",
        ])
    death = result.get("death_event_hp_evidence", {})
    death_rows = death.get("row_counts", {})
    lines.extend([
        "## Death-event / target-HP same-row evidence",
        "",
        f"- Log-row denominator: {death.get('log_row_denominator', 0):,}",
        f"- Top-level death rows: {death_rows.get('top_level_death_rows', 0):,}",
        f"- Detail death rows: {death_rows.get('detail_death_rows', 0):,}",
        f"- Rows with any top-level or detail death kind: {death_rows.get('any_death_kind_rows', 0):,}",
        f"- Target HP positive-to-zero rows (any event kind): {death_rows.get('target_hp_positive_to_zero_rows', 0):,}",
        f"- Detail-death rows also showing target HP positive-to-zero: {death_rows.get('detail_death_rows_with_target_hp_positive_to_zero', 0):,}",
        f"- Death-kind rows also showing target HP positive-to-zero: {death_rows.get('any_death_kind_rows_with_target_hp_positive_to_zero', 0):,}",
        f"- Detail-death rows with actor and target objects: {death_rows.get('detail_death_rows_with_actor_and_target_objects', 0):,}",
        f"- Detail-death rows with exact numeric logId and turnNo: {death_rows.get('detail_death_rows_with_exact_log_id_and_turn', 0):,}",
        f"- Summary matches with detail-death records: {death.get('summary_matches_with_detail_death', 0):,}",
        f"- Summary matches with a death-kind row and target HP positive-to-zero: {death.get('summary_matches_with_death_and_target_hp_positive_to_zero', 0):,}",
        f"- Death-event matches with no match summary: {death.get('death_event_matches_without_summary', 0):,}",
        "",
        "**Target HP pair states (fixed categories; raw values withheld)**",
    ])
    for state, count in sorted(death.get("target_hp_transition_state_counts", {}).items()):
        lines.append(f"- {state}: {count:,}")
    lines.extend(["", "**Detail-death matches by matched summary state**"])
    for state, count in sorted(death.get("detail_death_by_ended_state", {}).items()):
        lines.append(f"- ended={state}: {count:,}")
    for state, count in sorted(death.get("detail_death_by_winner_field_state", {}).items()):
        lines.append(f"- winner_field={state}: {count:,}")
    for state, count in sorted(death.get("detail_death_by_result_field_state", {}).items()):
        lines.append(f"- result_field={state}: {count:,}")
    lines.extend([
        "",
        "These are full-corpus aggregate co-observations, not a kill attribution or causal rule. Event/HP same-row co-occurrence, exact logId/turnNo presence, and match-summary outcome states do not establish event identity, canonical ordering, actor ownership, current-viewer legality, or server mechanics.",
        "",
    ])
    lines.extend(["## Numeric transition buckets", ""])
    for metric, values in result["numeric_state_transitions"].items():
        lines.append(f"### {metric}")
        lines.append("")
        lines.extend(f"- {bucket}: {count:,}" for bucket, count in sorted(values.items()))
        lines.append("")
    lines.extend([
        "## Scope limits",
        "",
        "- Result, event-kind, participant, and effect identity strings are not emitted.",
        "- HP/shield changes are binned; absolute game-state values are not disclosed.",
        "- Effect lifecycle output is category co-occurrence, not same-effect identity tracking.",
        "- Death-event / target-HP output is same-row aggregate co-observation, not kill causality or actor attribution.",
        "- This output does not establish privacy clearance, WP-A acceptance, or publication authorization.",
        "",
    ])
    return "\n".join(lines)


def analyze_artifact(artifact_dir: Path) -> dict[str, Any]:
    paths = validate_artifact(artifact_dir)
    result = aggregate_match_log_records(
        iter_parquet_records(paths["matches"]),
        iter_parquet_records(paths["logs"]),
    )
    result["source"]["artifact_manifest_sha256"] = EXPECTED_MANIFEST_SHA256
    result["viewer_permission_cross_tab"] = build_viewer_permission_report(artifact_dir, artifact_dir)
    result["raw_automation_control_cross_tab"] = build_raw_automation_control_report(artifact_dir)
    return result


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
    args.markdown.write_text(render_markdown(result), encoding="utf-8")
    print(
        "Analyzed pinned match/log families: "
        f"{result['counts']['match_summary_rows']} match summaries; "
        f"{result['counts']['combat_log_rows']} logs; "
        f"{result['viewer_permission_cross_tab']['snapshotCount']} raw viewer snapshots; aggregate-only output."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
