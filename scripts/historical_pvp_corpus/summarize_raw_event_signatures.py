#!/usr/bin/env python3
"""Aggregate-only same-row signatures for pinned raw nested combat events.

Only bounded event-kind and side enums plus object/presence shapes are emitted.
Raw text, actor/target keys or names, skill identifiers, timestamps, log IDs,
formula values and unknown enum strings are never emitted.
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
        PINNED_SOURCE_HEAD_SHA,
        PINNED_SOURCE_RUN_ID,
        sha256_file,
    )
    from .summarize_raw_misc_schema import (
        EXPECTED_FAMILY_ROWS,
        RawMiscSchemaError,
        _iter_family_records,
        _read_pinned_manifest,
    )
except ImportError:  # direct script execution from the workflow CLI
    from audit_raw_privacy import (
        PINNED_ARCHIVE_SHA256,
        PINNED_SOURCE_HEAD_SHA,
        PINNED_SOURCE_RUN_ID,
        sha256_file,
    )
    from summarize_raw_misc_schema import (
        EXPECTED_FAMILY_ROWS,
        RawMiscSchemaError,
        _iter_family_records,
        _read_pinned_manifest,
    )

SCHEMA = "veyra.historical_pvp_raw_event_same_row_signatures.v1"
EVENT_KIND_ALLOWLIST = frozenset((
    "attack",
    "passive",
    "status",
    "advanced_resource",
    "support",
    "npc_support",
    "heal",
    "revive",
    "splash",
    "npc_skill_damage",
))
SIDE_ALLOWLIST = frozenset(("ally", "enemy"))
MAX_SIGNATURES = 512


class RawEventSignatureError(ValueError):
    """Raised when pinned input or aggregate invariants fail."""


def _object_state(parent: Any, key: str) -> tuple[str, dict[str, Any] | None]:
    """Preserve absent/null/object-empty/object-nonempty/non-object states."""
    if not isinstance(parent, dict):
        return "not_applicable", None
    if key not in parent:
        return "absent", None
    value = parent[key]
    if value is None:
        return "null", None
    if isinstance(value, dict):
        return ("empty_object" if not value else "nonempty_object"), value
    return "malformed_type", None


def _side_state(actor_or_target: dict[str, Any] | None) -> str:
    if actor_or_target is None:
        return "not_applicable"
    if "side" not in actor_or_target:
        return "missing"
    value = actor_or_target["side"]
    if value is None:
        return "null"
    if isinstance(value, str):
        if value in SIDE_ALLOWLIST:
            return value
        return "other_string"
    return "malformed_type"


def _kind_bucket(details: dict[str, Any] | None) -> str:
    if details is None:
        return "untyped"
    if "kind" not in details:
        return "missing"
    value = details["kind"]
    if value is None:
        return "null"
    if not isinstance(value, str):
        return "malformed_type"
    if not value.strip():
        return "empty_string"
    if value in EVENT_KIND_ALLOWLIST:
        return value
    return "other_kind"


def _side_relation(actor_side: str, target_side: str) -> str:
    if actor_side not in SIDE_ALLOWLIST or target_side not in SIDE_ALLOWLIST:
        return "undetermined"
    return f"{actor_side}_to_{target_side}"


def _event_signature(event: Any) -> tuple[str, ...]:
    """Return only allowlisted enums and fixed shape labels for one event."""
    if not isinstance(event, dict):
        return (
            "non_object_event_item", "not_applicable", "not_applicable",
            "not_applicable", "not_applicable", "not_applicable",
            "not_applicable", "not_applicable", "undetermined",
        )

    details_state, details = _object_state(event, "details")
    actor_state, actor = _object_state(details, "actor")
    target_state, target = _object_state(details, "target")
    skill_state, _skill = _object_state(details, "skill")
    formula_state, _formula = _object_state(details, "formula")
    actor_side = _side_state(actor)
    target_side = _side_state(target)
    return (
        _kind_bucket(details),
        details_state,
        actor_state,
        actor_side,
        target_state,
        target_side,
        skill_state,
        formula_state,
        _side_relation(actor_side, target_side),
    )


_SIGNATURE_FIELDS = (
    "event_kind_bucket",
    "details_shape",
    "actor_shape",
    "actor_side_bucket",
    "target_shape",
    "target_side_bucket",
    "skill_shape",
    "formula_shape",
    "side_relation",
)


def summarize_raw_event_signatures(
    records: Iterable[dict[str, Any]],
    *,
    expected_rows: int,
    max_signatures: int = MAX_SIGNATURES,
) -> dict[str, Any]:
    """Count same-row event signatures without emitting event/source values."""
    if not isinstance(expected_rows, int) or isinstance(expected_rows, bool) or expected_rows < 0:
        raise RawEventSignatureError("Expected raw row count must be a nonnegative integer")
    if not isinstance(max_signatures, int) or isinstance(max_signatures, bool) or max_signatures < 1:
        raise RawEventSignatureError("Maximum signature count must be a positive integer")

    rows_seen = 0
    rows_with_events = 0
    event_occurrences = 0
    new_logs_state_counts: Counter[str] = Counter()
    event_occurrences_by_kind: Counter[str] = Counter()
    signature_events: Counter[tuple[str, ...]] = Counter()
    signature_rows: Counter[tuple[str, ...]] = Counter()

    for record in records:
        if not isinstance(record, dict):
            raise RawEventSignatureError("Decoded raw source row is not an object")
        rows_seen += 1

        _d_state, d = _object_state(record, "d")
        _state_state, state = _object_state(d, "state")
        if state is None:
            new_logs_state = "parent_not_object"
            new_logs = None
        elif "new_logs" not in state:
            new_logs_state, new_logs = "missing", None
        else:
            new_logs = state["new_logs"]
            if new_logs is None:
                new_logs_state = "null"
            elif isinstance(new_logs, list):
                new_logs_state = "empty_array" if not new_logs else "nonempty_array"
            else:
                new_logs_state = "malformed_type"
        new_logs_state_counts[new_logs_state] += 1

        if not isinstance(new_logs, list) or not new_logs:
            continue

        rows_with_events += 1
        row_signatures: set[tuple[str, ...]] = set()
        for event in new_logs:
            signature = _event_signature(event)
            signature_events[signature] += 1
            event_occurrences += 1
            event_occurrences_by_kind[signature[0]] += 1
            row_signatures.add(signature)
            if len(signature_events) > max_signatures:
                raise RawEventSignatureError("Distinct event signature count exceeds the pinned safety limit")
        for signature in row_signatures:
            signature_rows[signature] += 1

    if rows_seen != expected_rows:
        raise RawEventSignatureError("Scanned raw row count differs from the pinned denominator")
    if sum(new_logs_state_counts.values()) != expected_rows:
        raise RawEventSignatureError("new_logs shape states do not reconcile to the raw row denominator")
    if sum(signature_events.values()) != event_occurrences:
        raise RawEventSignatureError("Event signature occurrence counts do not reconcile")
    if sum(signature_rows.values()) < rows_with_events:
        raise RawEventSignatureError("Per-signature snapshot row counts do not cover snapshots with events")
    if any(value > rows_seen for value in signature_rows.values()):
        raise RawEventSignatureError("A signature is counted in more snapshot rows than the raw denominator")

    signatures = []
    for key in sorted(signature_events):
        item = dict(zip(_SIGNATURE_FIELDS, key))
        item["event_occurrences"] = int(signature_events[key])
        item["snapshot_rows"] = int(signature_rows[key])
        signatures.append(item)

    return {
        "schema": SCHEMA,
        "raw_snapshot_rows": rows_seen,
        "raw_rows_with_nonempty_new_logs": rows_with_events,
        "new_logs_shape_counts": {
            key: int(new_logs_state_counts[key])
            for key in ("missing", "null", "empty_array", "nonempty_array", "malformed_type", "parent_not_object")
        },
        "nested_event_occurrences": event_occurrences,
        "distinct_same_row_signatures": len(signatures),
        "event_kind_bucket_occurrences": {
            key: int(event_occurrences_by_kind[key]) for key in sorted(event_occurrences_by_kind)
        },
        "signatures": signatures,
        "scope": {
            "event_kind_allowlist": sorted(EVENT_KIND_ALLOWLIST),
            "side_allowlist": sorted(SIDE_ALLOWLIST),
            "unknown_event_kind_strings": "collapsed_to_other_kind",
            "unknown_side_strings": "collapsed_to_other_string",
            "raw_values_emitted": False,
            "event_text_emitted": False,
            "actor_target_names_or_keys_emitted": False,
            "skill_identifiers_emitted": False,
            "timestamps_or_log_identifiers_emitted": False,
            "formula_values_emitted": False,
            "same_row_cooccurrence_only": True,
        },
        "limitations": [
            "Signatures describe co-occurring nested raw event shapes only; they do not establish event meaning, sequence, chronology, ownership or authorization.",
            "The kind and side labels are limited to the maintained R246 allowlists; all unknown strings collapse to a bounded category.",
            "Actor/target side direction is not a viewer-relative or turn-owner relation.",
            "No log IDs, timestamps, source text, raw values, participant names, keys, skill IDs or formula values are emitted.",
            "This historical census is not a current-client contract, event replay, action legality result or mechanic-support qualification.",
        ],
    }


def build_report(artifact_dir: Path) -> dict[str, Any]:
    source_dir = Path(artifact_dir)
    manifest, manifest_sha256 = _read_pinned_manifest(source_dir)
    parquet_meta = manifest.get("parquet", {})
    family_totals = manifest.get("totals", {}).get("family_counts", {})
    info = parquet_meta.get("raw") if isinstance(parquet_meta, dict) else None
    if not isinstance(info, dict) or not isinstance(family_totals, dict):
        raise RawEventSignatureError("Pinned manifest is missing the raw family descriptor")

    expected_rows = EXPECTED_FAMILY_ROWS["raw"]
    if family_totals.get("raw") != expected_rows or info.get("rows") != expected_rows:
        raise RawEventSignatureError("Raw family row count differs from the pinned denominator")
    path_name = info.get("path")
    if not isinstance(path_name, str) or Path(path_name).name != path_name:
        raise RawEventSignatureError("Raw Parquet path is unsafe")
    parquet_path = source_dir / path_name
    if not parquet_path.is_file():
        raise RawEventSignatureError("Pinned raw Parquet file is missing")
    actual_bytes = parquet_path.stat().st_size
    actual_sha256 = sha256_file(parquet_path)
    if actual_bytes != info.get("bytes") or actual_sha256 != info.get("sha256"):
        raise RawEventSignatureError("Raw Parquet size/SHA-256 differs from pinned manifest")

    result = summarize_raw_event_signatures(
        _iter_family_records(parquet_path, family="raw", expected_rows=expected_rows),
        expected_rows=expected_rows,
    )
    result["source"] = {
        "workflow_run_id": PINNED_SOURCE_RUN_ID,
        "source_head_sha": PINNED_SOURCE_HEAD_SHA,
        "source_archive_sha256": PINNED_ARCHIVE_SHA256,
        "parser_manifest_sha256": manifest_sha256,
        "raw_file_bytes": actual_bytes,
        "raw_file_sha256": actual_sha256,
        "analysis_code_sha256": sha256_file(Path(__file__)),
    }
    return result


def render_markdown(report: dict[str, Any]) -> str:
    source = report["source"]
    lines = [
        "# Pinned raw nested-event same-row signature census",
        "",
        "Aggregate-only co-occurrence inventory. Raw event text, participant details, identifiers and formula values are not emitted.",
        "",
        f"- Source run: {source['workflow_run_id']}",
        f"- Source archive SHA-256: {source['source_archive_sha256']}",
        f"- Parser manifest SHA-256: {source['parser_manifest_sha256']}",
        f"- Raw Parquet SHA-256: {source['raw_file_sha256']}",
        "",
        "## Denominators",
        "",
        f"- Raw snapshot rows: {report['raw_snapshot_rows']:,}",
        f"- Rows with nonempty new_logs: {report['raw_rows_with_nonempty_new_logs']:,}",
        f"- Nested event occurrences: {report['nested_event_occurrences']:,}",
        f"- Distinct same-row signatures: {report['distinct_same_row_signatures']:,}",
        "",
        "## Event-kind bucket counts",
        "",
        "| Fixed event-kind bucket | Event occurrences |",
        "|---|---:|",
    ]
    for kind, count in report["event_kind_bucket_occurrences"].items():
        lines.append(f"| {kind} | {count:,} |")
    lines += [
        "",
        "## Same-row signatures",
        "",
        "| Kind | Details shape | Actor shape | Actor side | Target shape | Target side | Skill shape | Formula shape | Side relation | Event occurrences | Snapshot rows |",
        "|---|---|---|---|---|---|---|---|---|---:|---:|",
    ]
    for item in report["signatures"]:
        lines.append(
            "| " + " | ".join(
                str(item[key]) for key in (
                    "event_kind_bucket", "details_shape", "actor_shape", "actor_side_bucket",
                    "target_shape", "target_side_bucket", "skill_shape", "formula_shape",
                    "side_relation",
                )
            ) + f" | {item['event_occurrences']:,} | {item['snapshot_rows']:,} |"
        )
    lines += ["", "## Interpretation limits", ""]
    lines.extend(f"- {limit}" for limit in report["limitations"])
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", required=True, type=Path)
    parser.add_argument("--output-json", required=True, type=Path)
    parser.add_argument("--markdown", required=True, type=Path)
    args = parser.parse_args(argv)

    try:
        report = build_report(args.artifact_dir)
    except (OSError, RawMiscSchemaError, RawEventSignatureError, KeyError, TypeError, ValueError) as error:
        print(f"RAW_EVENT_SIGNATURE_CENSUS_FAILED: {error}", file=sys.stderr)
        return 2

    args.output_json.parent.mkdir(parents=True, exist_ok=True)
    args.markdown.parent.mkdir(parents=True, exist_ok=True)
    args.output_json.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    args.markdown.write_text(render_markdown(report), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
