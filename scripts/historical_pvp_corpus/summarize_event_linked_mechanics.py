#!/usr/bin/env python3
"""Aggregate-only same-event joins for rare proc and status/tick mechanics.

This analyzes only the already-pinned standalone logs Parquet family. It keeps
source identifiers and values transient, emits bounded categories/counts, and
does not infer event chronology, trigger causality, viewer identity or rule
semantics from same-row co-occurrence.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
from typing import Any, Iterable

try:
    from .analyze_raw_cursor_log_links import (
        BAD_NUMBER,
        PARQUET,
        ROWS,
        _ident,
        _iter_parquet,
        _read_manifest,
        _state,
        sha256_file,
    )
except ImportError:  # direct script execution from the workflow CLI
    from analyze_raw_cursor_log_links import (
        BAD_NUMBER,
        PARQUET,
        ROWS,
        _ident,
        _iter_parquet,
        _read_manifest,
        _state,
        sha256_file,
    )

SCHEMA = "veyra.historical_pvp_event_linked_mechanics.v1"
MAX_CONTEXT_SIGNATURES = 512

# These are fixed source paths selected from the accepted effect/proc census.
# Their raw values are never emitted. Keep boolean, numeric and object fields
# distinct; in particular free_token_proc is not free_token_chance.
SIGNAL_FIELDS = (
    "poisoner_instinct_chance",
    "power23_proc_bonus",
    "power23_hunter_proc_bonus",
    "free_token_proc",
    "free_token_chance",
    "poison_healing_reduction_active",
    "target_poisoned_before_exchange",
    "raw_tick_damage",
    "tick_damage_preview",
    "tick_max_hp_rate",
    "duration_full_turns",
    "duration_turns",
    "turns_left",
    "ready_owner_turn",
    "shield_duration_full_turns",
)
PAIR_FIELDS = (
    "poisoner_instinct_chance",
    "power23_proc_bonus",
    "power23_hunter_proc_bonus",
    "free_token_proc",
    "free_token_chance",
    "poison_healing_reduction_active",
    "target_poisoned_before_exchange",
    "raw_tick_damage",
    "tick_damage_preview",
    "tick_max_hp_rate",
)

EVENT_KIND_MAP = {
    "attack": "attack", "damage": "damage", "heal": "heal",
    "effect": "effect", "effect_apply": "effect_apply",
    "effect_applied": "effect_apply", "apply_effect": "effect_apply",
    "effect_tick": "effect_tick", "tick_effect": "effect_tick",
    "effect_expire": "effect_expire", "expire_effect": "effect_expire",
    "effect_clear": "effect_clear", "clear_effect": "effect_clear",
    "revive": "revive", "death": "death", "shield": "shield",
    "buff": "buff", "debuff": "debuff", "resource": "resource",
    "turn": "turn", "status": "status", "skill": "skill",
    "critical": "critical", "crit": "critical", "counter": "counter",
    "retaliation": "retaliation", "passive": "passive",
}
EVENT_BUCKETS = tuple(sorted(set(EVENT_KIND_MAP.values()) | {
    "missing", "null", "empty_string", "malformed_type", "other_kind",
}))
CURSOR_STATE_FIELDS = (
    ("match_id", "matchId"),
    ("row_id", "id"),
    ("log_id", "logId"),
    ("turn_no", "turnNo"),
)


class EventLinkedMechanicsError(ValueError):
    """Raised when the pinned event input or aggregate contract is invalid."""


def _own(parent: Any, key: str) -> tuple[bool, Any]:
    return (True, parent[key]) if isinstance(parent, dict) and key in parent else (False, None)


def _path_state(parent: Any, dotted_path: str) -> str:
    """Classify a nested path without exposing a source value."""
    parts = dotted_path.split(".")
    current = parent
    for index, part in enumerate(parts):
        if not isinstance(current, dict):
            return "parent_" + _state(True, current)
        if part not in current:
            return "missing" if index == len(parts) - 1 else "parent_missing"
        current = current[part]
    return _state(True, current)


def _object_shape(parent: Any, key: str) -> str:
    if not isinstance(parent, dict):
        return "not_applicable"
    if key not in parent:
        return "absent"
    value = parent[key]
    if value is None:
        return "null"
    if isinstance(value, dict):
        return "empty_object" if not value else "nonempty_object"
    return "malformed_type"


def _event_kind(value: Any) -> str:
    if value is None:
        return "null"
    if value is BAD_NUMBER or not isinstance(value, str):
        return "malformed_type"
    normalized = value.strip().casefold().replace("-", "_").replace(" ", "_")
    if not normalized:
        return "empty_string"
    return EVENT_KIND_MAP.get(normalized, "other_kind")


def _side_bucket(parent: Any) -> str:
    if not isinstance(parent, dict):
        return "not_applicable"
    if "side" not in parent:
        return "missing"
    value = parent["side"]
    if value is None:
        return "null"
    if isinstance(value, str):
        if value in ("ally", "enemy"):
            return value
        return "other_string"
    return "malformed_type"


def _relation(actor_side: str, target_side: str) -> str:
    if actor_side not in ("ally", "enemy") or target_side not in ("ally", "enemy"):
        return "undetermined"
    return "same_side" if actor_side == target_side else "opposing_sides"


def _signal_is_present(state: str) -> bool:
    return state != "missing" and not state.startswith("parent_")


def summarize_event_linked_mechanics(
    records: Iterable[dict[str, Any]],
    *,
    expected_rows: int,
    max_context_signatures: int = MAX_CONTEXT_SIGNATURES,
) -> dict[str, Any]:
    if not isinstance(expected_rows, int) or isinstance(expected_rows, bool) or expected_rows < 0:
        raise EventLinkedMechanicsError("Expected logs row count must be a nonnegative integer")
    if not isinstance(max_context_signatures, int) or isinstance(max_context_signatures, bool) or max_context_signatures < 1:
        raise EventLinkedMechanicsError("Maximum context signature count must be a positive integer")

    rows_seen = 0
    shape_counts: dict[str, Counter[str]] = {name: Counter() for name in SIGNAL_FIELDS}
    present_rows: Counter[str] = Counter()
    by_event_kind: dict[str, Counter[str]] = {name: Counter() for name in SIGNAL_FIELDS}
    by_details_kind: dict[str, Counter[str]] = {name: Counter() for name in SIGNAL_FIELDS}
    by_relation: dict[str, Counter[str]] = {name: Counter() for name in SIGNAL_FIELDS}
    by_skill_shape: dict[str, Counter[str]] = {name: Counter() for name in SIGNAL_FIELDS}
    cursor_shape_counts: dict[str, dict[str, Counter[str]]] = {
        name: {field: Counter() for field, _source_key in CURSOR_STATE_FIELDS}
        for name in SIGNAL_FIELDS
    }
    context_signatures: dict[str, Counter[tuple[str, ...]]] = {
        name: Counter() for name in SIGNAL_FIELDS
    }
    signal_matches: dict[str, set[tuple[str, str]]] = {name: set() for name in SIGNAL_FIELDS}
    signal_actors: dict[str, set[tuple[tuple[str, str], tuple[str, str]]]] = {
        name: set() for name in SIGNAL_FIELDS
    }
    signal_targets: dict[str, set[tuple[tuple[str, str], tuple[str, str]]]] = {
        name: set() for name in SIGNAL_FIELDS
    }
    signal_pairs: dict[str, set[tuple[tuple[str, str], tuple[str, str], tuple[str, str]]]] = {
        name: set() for name in SIGNAL_FIELDS
    }
    pairwise: dict[tuple[str, str], Counter[tuple[str, str]]] = {
        (left, right): Counter()
        for index, left in enumerate(PAIR_FIELDS)
        for right in PAIR_FIELDS[index + 1:]
    }
    pairwise_rows: Counter[tuple[str, str]] = Counter()

    for row in records:
        if not isinstance(row, dict) or not isinstance(row.get("d"), dict):
            raise EventLinkedMechanicsError("Decoded logs row is not an object with object payload")
        data = row["d"]
        rows_seen += 1
        cursor_states = {
            field: _state(source_key in data, data.get(source_key))
            for field, source_key in CURSOR_STATE_FIELDS
        }
        details = data.get("details") if isinstance(data.get("details"), dict) else None
        actor = details.get("actor") if isinstance(details, dict) and isinstance(details.get("actor"), dict) else None
        target = details.get("target") if isinstance(details, dict) and isinstance(details.get("target"), dict) else None
        skill = details.get("skill") if isinstance(details, dict) and isinstance(details.get("skill"), dict) else None

        event_kind = _event_kind(data.get("kind")) if "kind" in data else "missing"
        details_kind = _event_kind(details.get("kind")) if isinstance(details, dict) and "kind" in details else (
            "parent_not_object" if details is None else "missing"
        )
        actor_shape = _object_shape(details, "actor")
        target_shape = _object_shape(details, "target")
        skill_shape = _object_shape(details, "skill")
        actor_side = _side_bucket(actor)
        target_side = _side_bucket(target)
        relation = _relation(actor_side, target_side)
        skill_name_state = _path_state(details, "skill.name")
        skill_id_state = _path_state(details, "skill.id")
        skill_cost_state = _path_state(details, "skill.cost")
        match_key = _ident(data.get("matchId")) if "matchId" in data else None
        actor_key = _ident(actor.get("key")) if isinstance(actor, dict) and "key" in actor else None
        target_key = _ident(target.get("key")) if isinstance(target, dict) and "key" in target else None

        row_signal_states: dict[str, str] = {}
        for signal in SIGNAL_FIELDS:
            # Traverse the original log row so absent, null and malformed
            # details/formula parents remain distinct source states.
            state = _path_state(data, "details.formula." + signal)
            row_signal_states[signal] = state
            shape_counts[signal][state] += 1
            if not _signal_is_present(state):
                continue
            present_rows[signal] += 1
            for field, cursor_state in cursor_states.items():
                cursor_shape_counts[signal][field][cursor_state] += 1
            by_event_kind[signal][event_kind] += 1
            by_details_kind[signal][details_kind] += 1
            by_relation[signal][relation] += 1
            by_skill_shape[signal][skill_shape] += 1
            signature = (
                event_kind, details_kind,
                cursor_states["match_id"], cursor_states["row_id"],
                cursor_states["log_id"], cursor_states["turn_no"],
                actor_shape, actor_side, target_shape, target_side, relation,
                skill_shape, skill_name_state, skill_id_state, skill_cost_state, state,
            )
            context_signatures[signal][signature] += 1
            if len(context_signatures[signal]) > max_context_signatures:
                raise EventLinkedMechanicsError("Distinct same-event context signatures exceed the safety limit")
            if match_key is not None:
                signal_matches[signal].add(match_key)
                if actor_key is not None:
                    signal_actors[signal].add((match_key, actor_key))
                if target_key is not None:
                    signal_targets[signal].add((match_key, target_key))
                if actor_key is not None and target_key is not None:
                    signal_pairs[signal].add((match_key, actor_key, target_key))

        for (left, right), counts in pairwise.items():
            left_state = row_signal_states[left]
            right_state = row_signal_states[right]
            if _signal_is_present(left_state) and _signal_is_present(right_state):
                counts[(left_state, right_state)] += 1
                pairwise_rows[(left, right)] += 1

    if rows_seen != expected_rows:
        raise EventLinkedMechanicsError("Scanned logs row count differs from the pinned denominator")
    for signal in SIGNAL_FIELDS:
        if sum(shape_counts[signal].values()) != rows_seen:
            raise EventLinkedMechanicsError("Signal source-state counts do not reconcile to logs rows")
        if sum(by_event_kind[signal].values()) != present_rows[signal]:
            raise EventLinkedMechanicsError("Event-kind co-occurrence counts do not reconcile")
        if sum(by_details_kind[signal].values()) != present_rows[signal]:
            raise EventLinkedMechanicsError("Details-kind co-occurrence counts do not reconcile")
        if sum(by_relation[signal].values()) != present_rows[signal]:
            raise EventLinkedMechanicsError("Actor/target relation counts do not reconcile")
        for field, counts in cursor_shape_counts[signal].items():
            if sum(counts.values()) != present_rows[signal]:
                raise EventLinkedMechanicsError("Same-event cursor shape counts do not reconcile")
        if sum(context_signatures[signal].values()) != present_rows[signal]:
            raise EventLinkedMechanicsError("Same-event context signature counts do not reconcile")
    for pair, counts in pairwise.items():
        if sum(counts.values()) != pairwise_rows[pair]:
            raise EventLinkedMechanicsError("Pairwise same-event co-occurrence counts do not reconcile")

    signals: dict[str, Any] = {}
    for signal in SIGNAL_FIELDS:
        signatures = []
        for key, count in sorted(context_signatures[signal].items()):
            fields = (
                "event_kind", "details_kind", "match_id_state", "row_id_state",
                "log_id_state", "turn_no_state", "actor_shape", "actor_side",
                "target_shape", "target_side", "actor_target_relation",
                "skill_shape", "skill_name_state", "skill_id_state",
                "skill_cost_state", "signal_value_shape",
            )
            item = dict(zip(fields, key))
            item["rows"] = int(count)
            signatures.append(item)
        signals[signal] = {
            "row_denominator": rows_seen,
            "rows_with_field": int(present_rows[signal]),
            "rows_without_field_or_valid_formula_parent": rows_seen - int(present_rows[signal]),
            "source_state_counts": {key: int(value) for key, value in sorted(shape_counts[signal].items())},
            "same_event_event_kind_counts": {key: int(value) for key, value in sorted(by_event_kind[signal].items())},
            "same_event_details_kind_counts": {key: int(value) for key, value in sorted(by_details_kind[signal].items())},
            "same_event_actor_target_relation_counts": {key: int(value) for key, value in sorted(by_relation[signal].items())},
            "same_event_skill_object_shape_counts": {key: int(value) for key, value in sorted(by_skill_shape[signal].items())},
            "same_event_cursor_shape_counts": {
                field: {key: int(value) for key, value in sorted(counts.items())}
                for field, counts in sorted(cursor_shape_counts[signal].items())
            },
            "distinct_matches_with_field": len(signal_matches[signal]),
            "distinct_match_actor_keys_with_field": len(signal_actors[signal]),
            "distinct_match_target_keys_with_field": len(signal_targets[signal]),
            "distinct_match_actor_target_pairs_with_field": len(signal_pairs[signal]),
            "same_event_context_signatures": signatures,
        }

    pairwise_summary = []
    for (left, right), counts in pairwise.items():
        pairwise_summary.append({
            "left_field": left,
            "right_field": right,
            "rows_with_both_fields": int(pairwise_rows[(left, right)]),
            "same_event_value_shape_pairs": [
                {"left_shape": states[0], "right_shape": states[1], "rows": int(count)}
                for states, count in sorted(counts.items())
            ],
        })

    return {
        "schema": SCHEMA,
        "logs_rows": rows_seen,
        "signal_fields": list(SIGNAL_FIELDS),
        "signals": signals,
        "same_event_signal_pairs": pairwise_summary,
        "safety_limits": {
            "maximum_context_signatures_per_field": max_context_signatures,
            "context_signature_count_is_fail_closed": True,
        },
        "scope": {
            "input_family": "standalone_logs_only",
            "same_event_definition": "fields co-occur on the same standalone logs row",
            "raw_values_emitted": False,
            "actor_target_keys_emitted": False,
            "match_identifiers_emitted": False,
            "skill_names_or_ids_emitted": False,
            "timestamps_or_log_ids_emitted": False,
            "cursor_shape_categories_emitted": True,
            "formula_values_emitted": False,
            "cross_family_event_identity_inferred": False,
            "chronology_or_turn_order_inferred": False,
            "trigger_causality_or_probability_inferred": False,
            "server_rule_or_action_legality_inferred": False,
        },
        "limitations": [
            "Same-row co-occurrence identifies fields emitted on one standalone log row; it does not establish that a field caused an effect or was sampled as a trigger probability.",
            "The pinned logs family has unknown perspective, source version and match mode. Actor/target keys and side are structural event context, not authenticated viewer or turn-owner identity.",
            "Event-row grouping does not establish chronology between rows, owner-turn clocks, applier/recipient expiry or token transitions.",
            "Match ID, row ID, log ID and turn number are reported only as same-row source-state categories; their values, uniqueness, cursor semantics, ordering and turn ownership are not established.",
            "Field values are reduced to JSON type/shape categories. No formula, percentage, skill identity or status semantics are reconstructed.",
            "The free_token_proc boolean and free_token_chance numeric paths remain distinct signals even when they occur on the same row.",
        ],
    }


def build_report(artifact_dir: Path) -> dict[str, Any]:
    directory = Path(artifact_dir)
    manifest, manifest_digest = _read_manifest(directory)
    parquet_info = manifest.get("parquet")
    totals = manifest.get("totals", {}).get("family_counts") if isinstance(manifest.get("totals"), dict) else None
    if not isinstance(parquet_info, dict) or not isinstance(totals, dict):
        raise EventLinkedMechanicsError("Pinned manifest is missing the Parquet family inventory")
    family = "logs"
    filename, expected_rows, expected_sha = PARQUET[family]
    info = parquet_info.get(family)
    parquet_path = directory / filename
    if not isinstance(info, dict) or info.get("path") != filename or info.get("rows") != expected_rows:
        raise EventLinkedMechanicsError("Logs Parquet descriptor differs from its pinned identity")
    if info.get("sha256") != expected_sha or totals.get(family) != expected_rows:
        raise EventLinkedMechanicsError("Logs Parquet digest or family denominator differs from pinned identity")
    if not parquet_path.is_file() or sha256_file(parquet_path) != expected_sha:
        raise EventLinkedMechanicsError("Logs Parquet file is missing or does not match the pinned digest")

    report = summarize_event_linked_mechanics(
        _iter_parquet(parquet_path, family, expected_rows),
        expected_rows=expected_rows,
    )
    report["source"] = {
        "workflow_run_id": 47816824681,
        "source_archive_sha256": manifest.get("archive", {}).get("sha256"),
        "manifest_sha256": manifest_digest,
        "logs_parquet_sha256": expected_sha,
        "logs_parquet_bytes": parquet_path.stat().st_size,
        "analysis_code_sha256": sha256_file(Path(__file__)),
        "logs_rows": expected_rows,
    }
    return report


def render_markdown(report: dict[str, Any]) -> str:
    source = report["source"]
    lines = [
        "# Pinned same-event mechanics field join",
        "",
        "Aggregate-only same-row co-occurrence across the accepted standalone logs family. Source values, identities and event bodies are not emitted.",
        "",
        f"- Source run: {source['workflow_run_id']}",
        f"- Source archive SHA-256: {source['source_archive_sha256']}",
        f"- Manifest SHA-256: {source['manifest_sha256']}",
        f"- Logs Parquet SHA-256: {source['logs_parquet_sha256']}",
        f"- Logs rows: {source['logs_rows']:,}",
        "",
        "## Same-event field presence and type/shape",
        "",
        "| Fixed field path | Rows with field | Distinct matches | Distinct actor keys | Distinct target keys |",
        "|---|---:|---:|---:|---:|",
    ]
    for field in SIGNAL_FIELDS:
        item = report["signals"][field]
        lines.append(
            f"| details.formula.{field} | {item['rows_with_field']:,} | "
            f"{item['distinct_matches_with_field']:,} | "
            f"{item['distinct_match_actor_keys_with_field']:,} | "
            f"{item['distinct_match_target_keys_with_field']:,} |"
        )
    lines.extend([
        "",
        "## Highest-count same-event context signatures",
        "",
        "The table uses fixed event/side/object-shape buckets. It does not expose skill names, IDs, values or event identifiers.",
        "",
        "| Field | Event kind | Details kind | Match / row / log / turn shape | Actor → target | Skill object | Signal value shape | Rows |",
        "|---|---|---|---|---|---|---|---:|",
    ])
    for field in SIGNAL_FIELDS:
        signatures = report["signals"][field]["same_event_context_signatures"]
        top = sorted(signatures, key=lambda item: (-item["rows"], item["event_kind"],
                     item["details_kind"], item["actor_target_relation"]))[:8]
        for item in top:
            lines.append(
                f"| {field} | {item['event_kind']} | {item['details_kind']} | "
                f"matchId={item['match_id_state']}; id={item['row_id_state']}; "
                f"logId={item['log_id_state']}; turnNo={item['turn_no_state']} | "
                f"{item['actor_target_relation']} | {item['skill_shape']} | "
                f"{item['signal_value_shape']} | {item['rows']:,} |"
            )
    lines.extend([
        "",
        "## Same-row signal-pair co-occurrence",
        "",
        "| Left signal | Right signal | Rows with both fields | Shape pairs |",
        "|---|---|---:|---:|",
    ])
    for pair in report["same_event_signal_pairs"]:
        if pair["rows_with_both_fields"] == 0:
            continue
        shapes = ", ".join(
            f"{value['left_shape']} × {value['right_shape']}: {value['rows']:,}"
            for value in pair["same_event_value_shape_pairs"]
        )
        lines.append(
            f"| {pair['left_field']} | {pair['right_field']} | "
            f"{pair['rows_with_both_fields']:,} | {shapes} |"
        )
    lines.extend(["", "## Interpretation limits", ""])
    lines.extend(f"- {limit}" for limit in report["limitations"])
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", type=Path, required=True)
    parser.add_argument("--output-json", type=Path, required=True)
    parser.add_argument("--markdown", type=Path, required=True)
    args = parser.parse_args()
    try:
        report = build_report(args.artifact_dir)
        args.output_json.parent.mkdir(parents=True, exist_ok=True)
        args.markdown.parent.mkdir(parents=True, exist_ok=True)
        args.output_json.write_text(json.dumps(report, sort_keys=True, indent=2) + "\n", encoding="utf-8")
        args.markdown.write_text(render_markdown(report), encoding="utf-8")
    except (EventLinkedMechanicsError, OSError, ValueError) as error:
        print(str(error))
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
