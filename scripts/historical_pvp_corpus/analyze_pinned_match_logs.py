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
import json
import math
from decimal import Decimal, localcontext
from pathlib import Path
from typing import Any, Iterable

EXPECTED_MANIFEST_SHA256 = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
EXPECTED_ARCHIVE_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
SOURCE_RUN_ID = 47816824681
SOURCE_HEAD_SHA = "b517c73391f62faa79464558abb8dbaeb3dc956a"
SOURCE_REPORT_SHA256 = "89bf6f90a07aa06960ae8ab90e6f4644fbf7a4ef6098b712967c7108431812f1"
EXPECTED_ROWS = {"logs": 7_016_751, "matches": 29_756}
ANALYSIS_SCHEMA = "veyra.historical_pvp_match_log_analysis.v1"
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
        }

    per_match_logs: dict[str, dict[str, Any]] = {}
    metric_deltas: dict[str, Counter] = {name: Counter() for name in DELTA_FIELDS}
    numeric_states: dict[str, Counter] = {name: Counter() for name in NUMERIC_VALUE_FIELDS}
    top_level_kind_counts: Counter = Counter()
    detail_kind_counts: Counter = Counter()
    formula_effect_types: Counter = Counter()
    missing_top_level_kind = 0
    missing_detail_kind = 0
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

        raw_kind = data.get("kind")
        if isinstance(raw_kind, str) and raw_kind.strip():
            top_level_kind_counts[event_kind_category(raw_kind)] += 1
        else:
            missing_top_level_kind += 1

        details = data.get("details")
        if isinstance(details, dict):
            raw_detail_kind = details.get("kind")
            if isinstance(raw_detail_kind, str) and raw_detail_kind.strip():
                detail_category = event_kind_category(raw_detail_kind)
                detail_kind_counts[detail_category] += 1
                if match_stats is not None:
                    if detail_category in LIFECYCLE_CATEGORIES:
                        match_stats["lifecycle_categories"].add(detail_category)
            else:
                missing_detail_kind += 1
            formula = details.get("formula")
            if isinstance(formula, dict) and "effect" in formula:
                formula_effect_types[value_state(formula["effect"])] += 1
        else:
            missing_detail_kind += 1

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

    def serialize_counter(counter: Counter) -> dict[str, int]:
        return {key: int(counter[key]) for key in sorted(counter)}

    serialized_cohorts = {
        f"{version}|{mode}": serialize_counter(counts)
        for (version, mode), counts in sorted(summary_cohorts.items())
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
            "families": ["matches", "logs"],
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
            "top_level_kind_missing_or_non_string": missing_top_level_kind,
            "details_kind_missing_or_non_string": missing_detail_kind,
            "values_not_in_fixed_allowlist_are_redacted": True,
        },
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
        f"{result['counts']['combat_log_rows']} logs; aggregate-only output."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
