#!/usr/bin/env python3
"""Aggregate same-object co-occurrence for five bounded historical formula paths.

Only fixed field-presence masks, value-state categories and reconciled
family-specific denominators are emitted. Raw values, event text, identifiers,
per-event rows and per-match output are never emitted.
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
import sys
from typing import Any, Iterable

try:
    from .audit_raw_privacy import (
        PINNED_ARCHIVE_SHA256,
        PINNED_MANIFEST_SHA256,
        PINNED_SOURCE_HEAD_SHA,
        PINNED_SOURCE_RUN_ID,
        sha256_file,
    )
    from .summarize_raw_misc_schema import (
        EXPECTED_FAMILY_ROWS as RAW_FAMILY_ROWS,
        ORIGINAL_JSON_COLUMN,
        RawMiscSchemaError,
        _MALFORMED_JSON_VALUE,
        _iter_family_records,
        _read_pinned_manifest,
    )
    from .summarize_event_linked_mechanics import (
        _event_kind,
        _object_shape,
        _relation,
        _side_bucket,
    )
except ImportError:  # direct script execution from the workflow CLI
    from audit_raw_privacy import (
        PINNED_ARCHIVE_SHA256,
        PINNED_MANIFEST_SHA256,
        PINNED_SOURCE_HEAD_SHA,
        PINNED_SOURCE_RUN_ID,
        sha256_file,
    )
    from summarize_raw_misc_schema import (
        EXPECTED_FAMILY_ROWS as RAW_FAMILY_ROWS,
        ORIGINAL_JSON_COLUMN,
        RawMiscSchemaError,
        _MALFORMED_JSON_VALUE,
        _iter_family_records,
        _read_pinned_manifest,
    )
    from summarize_event_linked_mechanics import (
        _event_kind,
        _object_shape,
        _relation,
        _side_bucket,
    )

SCHEMA = "veyra.historical_pvp_counter_splash_formula_cooccurrence.v1"
LOG_ROWS = 7_016_751
RAW_ROWS = RAW_FAMILY_ROWS["raw"]
LOG_FAMILY_ROWS = {"logs": LOG_ROWS}
FORMULA_FIELDS = (
    "balanced_damage_base",
    "counter_multiplier",
    "splash_damage_base",
    "splash_damage_input",
    "splash_ratio",
)
FORMULA_FIELD_DENOMINATOR = len(FORMULA_FIELDS)
FORMULA_OBJECT_STATES = ("missing", "null", "malformed_type", "object")
VALUE_STATES = (
    "missing",
    "null",
    "malformed_nonfinite_number",
    "malformed_type",
    "empty_string",
    "whitespace_only_string",
    "nonempty_string",
    "number_zero",
    "number_negative_integer",
    "number_negative_fractional",
    "number_positive_integer",
    "number_positive_fractional",
    "boolean_false",
    "boolean_true",
    "empty_array",
    "nonempty_array",
    "empty_object",
    "nonempty_object",
)
CONTAINER_STATES = ("missing", "null", "malformed_type", "empty_array", "nonempty_array")


class CounterSplashCooccurrenceError(ValueError):
    """Raised when source rows or aggregate denominators violate the contract."""


SKILL_BOOK_PATH = Path(__file__).resolve().parents[2] / "data" / "skill_book.json"


def _load_canonical_skill_names() -> tuple[frozenset[str], str]:
    if not SKILL_BOOK_PATH.is_file():
        raise CounterSplashCooccurrenceError("canonical skill book is missing")
    try:
        payload = json.loads(SKILL_BOOK_PATH.read_text(encoding="utf-8"))
        digest = sha256_file(SKILL_BOOK_PATH)
    except (OSError, ValueError) as error:
        raise CounterSplashCooccurrenceError("canonical skill book could not be read") from error
    skills = payload.get("skills") if isinstance(payload, dict) else None
    if not isinstance(skills, dict) or not skills:
        raise CounterSplashCooccurrenceError("canonical skill book has no named skills object")
    names = frozenset(name for name in skills if isinstance(name, str) and name)
    if len(names) != len(skills):
        raise CounterSplashCooccurrenceError("canonical skill book contains a malformed skill name")
    return names, digest


CANONICAL_SKILL_NAMES, SKILL_BOOK_SHA256 = _load_canonical_skill_names()


def _own(mapping: Any, key: str) -> tuple[bool, Any]:
    if isinstance(mapping, dict) and key in mapping:
        return True, mapping[key]
    return False, None


def _path_value(mapping: Any, dotted_path: str) -> tuple[bool, Any]:
    current = mapping
    for component in dotted_path.split("."):
        present, current = _own(current, component)
        if not present:
            return False, None
    return True, current


def _formula_object_state(present: bool, value: Any) -> str:
    if not present:
        return "missing"
    if value is None:
        return "null"
    if isinstance(value, dict):
        return "object"
    return "malformed_type"


def _value_state(present: bool, value: Any) -> str:
    if not present:
        return "missing"
    if value is None:
        return "null"
    if value is _MALFORMED_JSON_VALUE:
        return "malformed_nonfinite_number"
    if isinstance(value, bool):
        return "boolean_true" if value else "boolean_false"
    if isinstance(value, (int, float)):
        if isinstance(value, float):
            import math
            if not math.isfinite(value):
                return "malformed_nonfinite_number"
            integral = value.is_integer()
        else:
            integral = True
        if value == 0:
            return "number_zero"
        sign = "negative" if value < 0 else "positive"
        precision = "integer" if integral else "fractional"
        return f"number_{sign}_{precision}"
    if isinstance(value, str):
        if value == "":
            return "empty_string"
        if not value.strip():
            return "whitespace_only_string"
        return "nonempty_string"
    if isinstance(value, list):
        return "empty_array" if not value else "nonempty_array"
    if isinstance(value, dict):
        return "empty_object" if not value else "nonempty_object"
    return "malformed_type"


def _presence_mask(formula: Any) -> int:
    if not isinstance(formula, dict):
        return 0
    mask = 0
    for index, field in enumerate(FORMULA_FIELDS):
        if field in formula:
            mask |= 1 << index
    return mask


def _signature_fields(mask: int) -> list[str]:
    return [field for index, field in enumerate(FORMULA_FIELDS) if mask & (1 << index)]


def _signature_rows(counter: Counter[int]) -> list[dict[str, Any]]:
    rows = []
    for mask in range(1 << FORMULA_FIELD_DENOMINATOR):
        count = int(counter.get(mask, 0))
        if count:
            rows.append({
                "present_fields": _signature_fields(mask),
                "observations": count,
            })
    return rows


def _counter_values(counter: Counter[str], order: tuple[str, ...]) -> dict[str, int]:
    return {name: int(counter.get(name, 0)) for name in order if counter.get(name, 0)}


def _formula_observation(formula_present: bool, formula: Any) -> tuple[str, int, dict[str, str]]:
    formula_state = _formula_object_state(formula_present, formula)
    mask = _presence_mask(formula)
    states: dict[str, str] = {}
    for field in FORMULA_FIELDS:
        present, value = _own(formula, field)
        states[field] = _value_state(present, value)
    return formula_state, mask, states


def _canonical_skill_name(details: Any) -> str:
    if not isinstance(details, dict) or "skill" not in details:
        return "missing"
    skill = details["skill"]
    if skill is None:
        return "null"
    if not isinstance(skill, dict):
        return "malformed_type"
    if "name" not in skill:
        return "missing"
    value = skill["name"]
    if value is None:
        return "null"
    if not isinstance(value, str):
        return "malformed_type"
    if not value.strip():
        return "empty_string"
    return value if value in CANONICAL_SKILL_NAMES else "other_string"


def _same_object_context(data: Any, mask: int) -> tuple[str, ...]:
    if not isinstance(data, dict):
        data = {}
    details = data.get("details") if isinstance(data.get("details"), dict) else None
    actor = details.get("actor") if isinstance(details, dict) and isinstance(details.get("actor"), dict) else None
    target = details.get("target") if isinstance(details, dict) and isinstance(details.get("target"), dict) else None
    if "kind" in data:
        event_kind = _event_kind(data["kind"])
    else:
        event_kind = "missing"
    if isinstance(details, dict):
        details_kind = _event_kind(details["kind"]) if "kind" in details else "missing"
    else:
        details_kind = "parent_not_object"
    return (
        "|".join(_signature_fields(mask)),
        event_kind,
        details_kind,
        _object_shape(details, "actor"),
        _object_shape(details, "target"),
        _relation(_side_bucket(actor), _side_bucket(target)),
        _object_shape(details, "skill"),
        _canonical_skill_name(details),
    )


class _SameObjectContextAccumulator:
    def __init__(self) -> None:
        self.signatures: Counter[tuple[str, ...]] = Counter()

    def add(self, data: Any, mask: int) -> None:
        if mask:
            self.signatures[_same_object_context(data, mask)] += 1

    def finish(self, *, expected: int) -> dict[str, Any]:
        if not isinstance(expected, int) or isinstance(expected, bool) or expected < 0:
            raise CounterSplashCooccurrenceError("same-object context denominator is invalid")
        total = sum(self.signatures.values())
        if total != expected:
            raise CounterSplashCooccurrenceError(
                "same-object context counts do not reconcile to formula objects with named fields"
            )
        rows = []
        for signature, count in sorted(self.signatures.items()):
            fields, event_kind, details_kind, actor_shape, target_shape, relation, skill_shape, skill_name = signature
            rows.append({
                "present_fields": fields.split("|") if fields else [],
                "top_level_event_kind": event_kind,
                "details_event_kind": details_kind,
                "actor_object_shape": actor_shape,
                "target_object_shape": target_shape,
                "actor_target_side_relation": relation,
                "skill_object_shape": skill_shape,
                "canonical_skill_name": skill_name,
                "observations": int(count),
            })
        return {
            "observation_denominator": total,
            "context_signature_count": len(rows),
            "context_signatures": rows,
        }


class _FormulaObservationAccumulator:
    def __init__(self) -> None:
        self.total = 0
        self.formula_states: Counter[str] = Counter()
        self.field_states: dict[str, Counter[str]] = {field: Counter() for field in FORMULA_FIELDS}
        self.signatures: Counter[int] = Counter()
        self.objects_with_any_field = 0

    def add(self, formula_present: bool, formula: Any) -> None:
        state, mask, values = _formula_observation(formula_present, formula)
        self.formula_states[state] += 1
        self.signatures[mask] += 1
        if mask:
            self.objects_with_any_field += 1
        for field, value_state in values.items():
            self.field_states[field][value_state] += 1
        self.total += 1

    def finish(self, *, expected: int | None = None) -> dict[str, Any]:
        total = self.total
        if expected is not None and total != expected:
            raise CounterSplashCooccurrenceError("formula observation count differs from its pinned denominator")
        if sum(self.formula_states.values()) != total or sum(self.signatures.values()) != total:
            raise CounterSplashCooccurrenceError("formula-object state or presence-mask counts do not reconcile")
        field_output = {}
        for field in FORMULA_FIELDS:
            counts = self.field_states[field]
            if sum(counts.values()) != total:
                raise CounterSplashCooccurrenceError(f"{field}: value states do not reconcile to the observation denominator")
            field_output[field] = {
                "denominator": total,
                "state_counts": _counter_values(counts, VALUE_STATES),
            }
        return {
            "observation_denominator": total,
            "formula_object_state_counts": _counter_values(self.formula_states, FORMULA_OBJECT_STATES),
            "objects_with_at_least_one_named_field": self.objects_with_any_field,
            "presence_signature_counts": _signature_rows(self.signatures),
            "presence_signature_count": len(self.signatures),
            "field_state_counts": field_output,
        }


def _summarize_formula_observations(observations: Iterable[tuple[bool, Any]], *, expected: int) -> dict[str, Any]:
    if not isinstance(expected, int) or isinstance(expected, bool) or expected < 0:
        raise CounterSplashCooccurrenceError("formula observation denominator is invalid")
    accumulator = _FormulaObservationAccumulator()
    for formula_present, formula in observations:
        accumulator.add(formula_present, formula)
    return accumulator.finish(expected=expected)


def summarize_standalone_logs(
    records: Iterable[dict[str, Any]], *, expected_rows: int = LOG_ROWS
) -> dict[str, Any]:
    accumulator = _FormulaObservationAccumulator()
    context_accumulator = _SameObjectContextAccumulator()
    for record in records:
        if not isinstance(record, dict):
            raise CounterSplashCooccurrenceError("logs family row is not an object")
        data_present, data = _own(record, "d")
        formula_present, formula = _path_value(record, "d.details.formula")
        accumulator.add(formula_present, formula)
        mask = _presence_mask(formula)
        if mask:
            context_accumulator.add(data if data_present else None, mask)

    result = accumulator.finish(expected=expected_rows)
    result["same_object_context"] = context_accumulator.finish(
        expected=accumulator.objects_with_any_field
    )
    result["family"] = "standalone_logs"
    result["parent_row_denominator"] = expected_rows
    result["row_unit"] = "one standalone logs Parquet row; formula and context are from the same details object"
    return result


def _container_state(present: bool, value: Any) -> str:
    if not present:
        return "missing"
    if value is None:
        return "null"
    if not isinstance(value, list):
        return "malformed_type"
    return "empty_array" if not value else "nonempty_array"


def _event_bucket(count: int) -> str:
    if count == 0:
        return "zero"
    if count == 1:
        return "one"
    if count <= 5:
        return "two_to_five"
    if count <= 10:
        return "six_to_ten"
    return "over_ten"


def summarize_raw_snapshots(
    records: Iterable[dict[str, Any]], *, expected_rows: int = RAW_ROWS
) -> dict[str, Any]:
    parent_rows = 0
    container_states: Counter[str] = Counter()
    event_parent_buckets: Counter[str] = Counter()
    event_accumulator = _FormulaObservationAccumulator()
    event_context_accumulator = _SameObjectContextAccumulator()
    parent_signature_counts: Counter[int] = Counter()
    parents_with_formula_objects = 0
    parents_with_any_named_field = 0
    parent_field_presence: Counter[str] = Counter()
    snapshots_with_nested_events = 0

    for record in records:
        if not isinstance(record, dict):
            raise CounterSplashCooccurrenceError("raw family row is not an object")
        container_present, nested_events = _path_value(record, "d.state.new_logs")
        state = _container_state(container_present, nested_events)
        container_states[state] += 1
        parent_rows += 1
        if state != "nonempty_array":
            event_parent_buckets[_event_bucket(0)] += 1
            continue

        snapshots_with_nested_events += 1
        masks_for_parent: set[int] = set()
        parent_has_formula_object = False
        parent_has_any_named_field = False
        parent_fields: set[str] = set()
        for event in nested_events:
            formula_present, formula = _path_value(event, "details.formula")
            event_accumulator.add(formula_present, formula)
            formula_state, mask, _states = _formula_observation(formula_present, formula)
            if mask:
                event_context_accumulator.add(event, mask)
            masks_for_parent.add(mask)
            if formula_state == "object":
                parent_has_formula_object = True
            if mask:
                parent_has_any_named_field = True
                parent_fields.update(_signature_fields(mask))
        event_parent_buckets[_event_bucket(len(nested_events))] += 1
        for mask in masks_for_parent:
            parent_signature_counts[mask] += 1
        if parent_has_formula_object:
            parents_with_formula_objects += 1
        if parent_has_any_named_field:
            parents_with_any_named_field += 1
        for field in parent_fields:
            parent_field_presence[field] += 1

    if parent_rows != expected_rows:
        raise CounterSplashCooccurrenceError("raw parent row count differs from its pinned denominator")
    event_denominator = event_accumulator.total
    events = event_accumulator.finish(expected=event_denominator)
    events["same_object_context"] = event_context_accumulator.finish(
        expected=event_accumulator.objects_with_any_field
    )
    if sum(container_states.values()) != parent_rows or sum(event_parent_buckets.values()) != parent_rows:
        raise CounterSplashCooccurrenceError("raw parent container/event buckets do not reconcile")
    if sum(parent_signature_counts.values()) < snapshots_with_nested_events:
        raise CounterSplashCooccurrenceError("raw parent signature counts cannot be below snapshots with nested events")
    return {
        "family": "embedded_raw_events",
        "snapshot_parent_denominator": parent_rows,
        "new_logs_container_state_counts": _counter_values(container_states, CONTAINER_STATES),
        "parent_snapshots_with_nested_events": snapshots_with_nested_events,
        "nested_event_count_per_parent_buckets": _counter_values(
            event_parent_buckets, ("zero", "one", "two_to_five", "six_to_ten", "over_ten")
        ),
        "nested_event_observation_denominator": event_denominator,
        "event_formula_observations": events,
        "parent_snapshots_with_at_least_one_formula_object": parents_with_formula_objects,
        "parent_snapshots_with_at_least_one_named_field": parents_with_any_named_field,
        "parent_snapshots_with_each_named_field": {
            field: int(parent_field_presence.get(field, 0)) for field in FORMULA_FIELDS
        },
        "parent_presence_signature_counts_nonexclusive": _signature_rows(parent_signature_counts),
        "parent_presence_signature_count": len(parent_signature_counts),
        "interpretation": (
            "Parent signature counts are nonexclusive: a snapshot is counted once for each distinct "
            "presence mask observed among its nested events. Event masks remain the primary same-object unit."
        ),
    }


def _family_source_descriptor(manifest: dict[str, Any], source_dir: Path, family: str, expected_rows: int) -> dict[str, Any]:
    parquet_meta = manifest.get("parquet", {})
    totals = manifest.get("totals", {}).get("family_counts", {})
    descriptor = parquet_meta.get(family) if isinstance(parquet_meta, dict) else None
    if not isinstance(descriptor, dict) or not isinstance(totals, dict):
        raise CounterSplashCooccurrenceError(f"{family}: pinned family descriptor is missing")
    if totals.get(family) != expected_rows or descriptor.get("rows") != expected_rows:
        raise CounterSplashCooccurrenceError(f"{family}: pinned family row count mismatch")
    path_name = descriptor.get("path")
    if not isinstance(path_name, str) or Path(path_name).name != path_name:
        raise CounterSplashCooccurrenceError(f"{family}: pinned Parquet path is unsafe")
    path = source_dir / path_name
    if not path.is_file():
        raise CounterSplashCooccurrenceError(f"{family}: pinned Parquet file is missing")
    size = path.stat().st_size
    digest = sha256_file(path)
    if size != descriptor.get("bytes") or digest != descriptor.get("sha256"):
        raise CounterSplashCooccurrenceError(f"{family}: Parquet byte count / SHA-256 differs from pinned manifest")
    return {"path": path, "rows": expected_rows, "bytes": size, "sha256": digest}


def build_report(artifact_dir: Path) -> dict[str, Any]:
    source_dir = Path(artifact_dir)
    manifest, manifest_sha256 = _read_pinned_manifest(source_dir)
    expected_family_counts = manifest.get("totals", {}).get("family_counts", {})
    if not isinstance(expected_family_counts, dict) or expected_family_counts.get("logs") != LOG_ROWS:
        raise CounterSplashCooccurrenceError("pinned standalone logs family denominator is invalid")
    if expected_family_counts.get("raw") != RAW_ROWS:
        raise CounterSplashCooccurrenceError("pinned raw family denominator is invalid")
    logs_descriptor = _family_source_descriptor(manifest, source_dir, "logs", LOG_ROWS)
    raw_descriptor = _family_source_descriptor(manifest, source_dir, "raw", RAW_ROWS)
    logs = summarize_standalone_logs(
        _iter_family_records(logs_descriptor["path"], family="logs", expected_rows=LOG_ROWS),
        expected_rows=LOG_ROWS,
    )
    raw = summarize_raw_snapshots(
        _iter_family_records(raw_descriptor["path"], family="raw", expected_rows=RAW_ROWS),
        expected_rows=RAW_ROWS,
    )
    return {
        "schema": SCHEMA,
        "source": {
            "workflow_run_id": PINNED_SOURCE_RUN_ID,
            "source_head_sha": PINNED_SOURCE_HEAD_SHA,
            "source_archive_sha256": PINNED_ARCHIVE_SHA256,
            "parser_manifest_sha256": manifest_sha256,
            "logs_parquet": {
                "rows": logs_descriptor["rows"], "bytes": logs_descriptor["bytes"], "sha256": logs_descriptor["sha256"]
            },
            "raw_parquet": {
                "rows": raw_descriptor["rows"], "bytes": raw_descriptor["bytes"], "sha256": raw_descriptor["sha256"]
            },
            "analysis_code_sha256": sha256_file(Path(__file__)),
            "skill_book_sha256": SKILL_BOOK_SHA256,
            "skill_book_path": "data/skill_book.json",
        },
        "formula_fields": list(FORMULA_FIELDS),
        "standalone_logs": logs,
        "embedded_raw": raw,
        "privacy": {
            "raw_values_emitted": False,
            "event_text_emitted": False,
            "participant_names_or_ids_emitted": False,
            "match_or_log_identifiers_emitted": False,
            "identifier_hashes_emitted": False,
            "per_event_or_per_match_rows_emitted": False,
            "canonical_skill_names_emitted": True,
            "noncanonical_skill_names_emitted": False,
        },
        "limitations": [
            "Presence signatures establish same-formula-object co-occurrence only, not historical field meaning, arithmetic, invocation or action identity.",
            "Context signatures associate that same formula object with fixed event/side categories and an exact canonical skill-book name only; they do not prove trigger causality or helper invocation.",
            "Standalone log rows and embedded raw event occurrences are separate denominators; equal counts are not row joins.",
            "Embedded parent signature counts are nonexclusive when different events in one snapshot have different masks.",
            "Only exact names from the digest-bound canonical skill book are emitted; every noncanonical skill string collapses to other_string.",
            "The report emits no raw values, event bodies, noncanonical skill strings, participant names, IDs, match/log identifiers, identifier hashes or row-level/per-match records.",
            "Actor/target ownership, viewer direction, trigger probability, event order, chronology, server acceptance and current-client behavior remain unestablished.",
            "Current helper analogues remain candidate relationships only; same-object context does not prove Mirror Aegis or Fireball source-to-helper mapping or numeric parity.",
        ],
    }


def render_markdown(report: dict[str, Any]) -> str:
    source = report["source"]
    lines = [
        "# Pinned counter/splash formula same-object co-occurrence census",
        "",
        "Aggregate-only same-object presence/value-state analysis; no raw formula values, event bodies or identifiers are emitted.",
        "",
        f"- Pinned source run: {source['workflow_run_id']}",
        f"- Source archive SHA-256: {source['source_archive_sha256']}",
        f"- Parser manifest SHA-256: {source['parser_manifest_sha256']}",
        f"- Standalone log rows: {report['standalone_logs']['parent_row_denominator']:,}",
        f"- Raw snapshot parents: {report['embedded_raw']['snapshot_parent_denominator']:,}",
        f"- Embedded nested-event objects: {report['embedded_raw']['nested_event_observation_denominator']:,}",
        f"- Canonical skill-book SHA-256: {source['skill_book_sha256']}",
        "",
        "## Standalone logs — same-row presence signatures",
        "",
        "| Present formula fields | Log rows |",
        "|---|---:|",
    ]
    for row in report["standalone_logs"]["presence_signature_counts"]:
        names = ", ".join(row["present_fields"]) if row["present_fields"] else "(none of the five)"
        lines.append(f"| {names} | {row['observations']:,} |")
    lines.extend([
        "", "## Standalone logs — same-object event context", "",
        "Each row below groups one nonempty formula-field signature with the event kind, details kind, actor/target object shapes, side relation, skill object shape and exact canonical skill name from the digest-bound skill book. Unknown skill strings are collapsed.",
        "",
        "| Formula fields | Event kind | Details kind | Actor shape | Target shape | Side relation | Skill shape | Canonical skill name | Rows |",
        "|---|---|---|---|---|---|---|---|---:|",
    ])
    for row in report["standalone_logs"]["same_object_context"]["context_signatures"]:
        names = ", ".join(row["present_fields"]) if row["present_fields"] else "(none of the five)"
        lines.append(
            f"| {names} | {row['top_level_event_kind']} | {row['details_event_kind']} | "
            f"{row['actor_object_shape']} | {row['target_object_shape']} | "
            f"{row['actor_target_side_relation']} | {row['skill_object_shape']} | "
            f"{row['canonical_skill_name']} | {row['observations']:,} |"
        )
    lines.extend(["", "## Embedded raw events — same-object presence signatures", "",
                  "| Present formula fields | Nested event objects |",
                  "|---|---:|"])
    for row in report["embedded_raw"]["event_formula_observations"]["presence_signature_counts"]:
        names = ", ".join(row["present_fields"]) if row["present_fields"] else "(none of the five)"
        lines.append(f"| {names} | {row['observations']:,} |")
    lines.extend([
        "", "## Embedded raw events — same-object event context", "",
        "These nested-event counts are separate from the parent-snapshot denominator and are not joined to standalone log rows.",
        "",
        "| Formula fields | Event kind | Details kind | Actor shape | Target shape | Side relation | Skill shape | Canonical skill name | Events |",
        "|---|---|---|---|---|---|---|---|---:|",
    ])
    for row in report["embedded_raw"]["event_formula_observations"]["same_object_context"]["context_signatures"]:
        names = ", ".join(row["present_fields"]) if row["present_fields"] else "(none of the five)"
        lines.append(
            f"| {names} | {row['top_level_event_kind']} | {row['details_event_kind']} | "
            f"{row['actor_object_shape']} | {row['target_object_shape']} | "
            f"{row['actor_target_side_relation']} | {row['skill_object_shape']} | "
            f"{row['canonical_skill_name']} | {row['observations']:,} |"
        )
    lines.extend(["", "## Value-state counts", ""])
    for family_name, family in (
        ("Standalone logs", report["standalone_logs"]),
        ("Embedded raw events", report["embedded_raw"]["event_formula_observations"]),
    ):
        lines.extend([f"### {family_name}", "", "| Field | State | Observations | Denominator |", "|---|---|---:|---:|"])
        for field, item in family["field_state_counts"].items():
            for state, count in item["state_counts"].items():
                lines.append(f"| {field} | {state} | {count:,} | {item['denominator']:,} |")
        lines.append("")
    lines.extend(["## Interpretation limits", ""])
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
        args.markdown.write_text(render_markdown(report), encoding="utf-8")
    except (CounterSplashCooccurrenceError, RawMiscSchemaError, OSError) as error:
        print(f"Counter/splash co-occurrence census failed: {error}", file=sys.stderr)
        return 1
    print(
        "Analyzed pinned counter/splash formula objects: "
        f"{report['standalone_logs']['parent_row_denominator']:,} standalone log rows, "
        f"{report['embedded_raw']['snapshot_parent_denominator']:,} raw snapshots, "
        f"{report['embedded_raw']['nested_event_observation_denominator']:,} nested event objects; aggregate-only."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
