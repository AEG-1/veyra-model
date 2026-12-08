#!/usr/bin/env python3
"""Aggregate-only JSON field-path/type/presence census for pinned raw/misc rows.

Only the existing pinned raw and misc Parquet families are read. Field names
pass through the static schema allowlist in audit_raw_privacy; unknown or
dynamic keys collapse to {redacted_key}. Source values and identifiers are
never emitted. Row-presence denominators and nested value-occurrence counts
are reported separately because arrays can repeat a path within one row.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import sys
from typing import Any, Iterable

try:
    from .audit_raw_privacy import (
        PINNED_ARCHIVE_SHA256,
        PINNED_MANIFEST_SHA256,
        PINNED_SOURCE_HEAD_SHA,
        PINNED_SOURCE_RUN_ID,
        safe_component,
        sha256_file,
    )
except ImportError:  # direct script execution from the workflow CLI
    from audit_raw_privacy import (
        PINNED_ARCHIVE_SHA256,
        PINNED_MANIFEST_SHA256,
        PINNED_SOURCE_HEAD_SHA,
        PINNED_SOURCE_RUN_ID,
        safe_component,
        sha256_file,
    )

TARGET_FAMILIES = ("raw", "misc")
EXPECTED_FAMILY_ROWS = {"raw": 42_296, "misc": 7}
SCHEMA = "veyra.historical_pvp_raw_misc_schema_presence.v1"
ORIGINAL_JSON_COLUMN = "original_json"

# These paths already have an explicit boolean contract in the raw automation
# crosswalk. Other fields are profiled descriptively without inferred semantics.
EXPECTED_BOOLEAN_PATHS = (
    "d.state.match.auto_play",
    "d.state.match.party_auto_play",
    "d.state.match.fast_enemy_turns",
    "d.state.match.fully_player_controlled",
    "d.state.me.caravan_auto_play",
)

_MALFORMED_JSON_VALUE = object()


class RawMiscSchemaError(ValueError):
    """Raised when the pinned artifact or the source rows violate the scan contract."""


def _parse_constant(_value: str) -> object:
    # Python's JSON decoder accepts NaN/Infinity as extensions. Preserve these
    # as an explicit malformed value state without copying their source token.
    return _MALFORMED_JSON_VALUE


def json_type_and_shape(value: Any) -> tuple[str, str]:
    """Return fixed JSON type and value-shape labels; never serialize values."""
    if value is _MALFORMED_JSON_VALUE:
        return "malformed", "malformed_nonstandard_number"
    if value is None:
        return "null", "null"
    if isinstance(value, bool):
        return "boolean", "boolean_true" if value else "boolean_false"
    if isinstance(value, (int, float)):
        if isinstance(value, float) and not math.isfinite(value):
            return "malformed", "malformed_nonfinite_number"
        if value == 0:
            return "number", "number_zero"
        return "number", "number_positive" if value > 0 else "number_negative"
    if isinstance(value, str):
        return "string", "empty_string" if not value.strip() else "nonempty_string"
    if isinstance(value, list):
        return "array", "empty_array" if not value else "nonempty_array"
    if isinstance(value, dict):
        return "object", "empty_object" if not value else "nonempty_object"
    return "malformed", "malformed_other_type"


def _path_value(record: dict[str, Any], dotted_path: str) -> tuple[bool, Any]:
    current: Any = record
    for component in dotted_path.split("."):
        if not isinstance(current, dict) or component not in current:
            return False, None
        current = current[component]
    return True, current


def _contract_boolean_state(present: bool, value: Any) -> str:
    if not present:
        return "missing"
    if value is None:
        return "null"
    if value is True:
        return "boolean_true"
    if value is False:
        return "boolean_false"
    return "malformed_type"


def summarize_family_records(
    records: Iterable[dict[str, Any]],
    *,
    family: str,
    expected_rows: int,
) -> dict[str, Any]:
    """Summarize one family with row presence and occurrence-shape denominators."""
    if family not in TARGET_FAMILIES:
        raise RawMiscSchemaError("Only pinned raw and misc families are in scope")
    if not isinstance(expected_rows, int) or expected_rows < 0:
        raise RawMiscSchemaError("Expected family row count must be a nonnegative integer")

    rows_seen = 0
    rows_with_path: Counter[str] = Counter()
    value_shapes: dict[str, Counter[str]] = defaultdict(Counter)
    value_types: dict[str, Counter[str]] = defaultdict(Counter)
    contract_boolean_states: dict[str, Counter[str]] = {
        path: Counter() for path in (EXPECTED_BOOLEAN_PATHS if family == "raw" else ())
    }

    for record in records:
        if not isinstance(record, dict):
            raise RawMiscSchemaError(f"{family}: decoded source row is not an object")
        rows_seen += 1
        row_paths: set[str] = set()

        def visit(value: Any, path: str) -> None:
            json_type, shape = json_type_and_shape(value)
            row_paths.add(path)
            value_types[path][json_type] += 1
            value_shapes[path][shape] += 1

            if isinstance(value, dict):
                for raw_key, child in value.items():
                    component = safe_component(raw_key)
                    child_path = f"{path}.{component}" if path else component
                    visit(child, child_path)
            elif isinstance(value, list):
                child_path = f"{path}[]"
                for child in value:
                    visit(child, child_path)

        for raw_key, child in record.items():
            component = safe_component(raw_key)
            visit(child, component)
        for path in row_paths:
            rows_with_path[path] += 1

        if family == "raw":
            for path, counts in contract_boolean_states.items():
                present, value = _path_value(record, path)
                counts[_contract_boolean_state(present, value)] += 1

    if rows_seen != expected_rows:
        raise RawMiscSchemaError(f"{family}: scanned row count differs from pinned denominator")

    all_paths = set(rows_with_path) | set(value_shapes)
    if family == "raw":
        # Emit established boolean paths even if they are absent on every row.
        all_paths.update(EXPECTED_BOOLEAN_PATHS)

    fields: list[dict[str, Any]] = []
    for path in sorted(all_paths):
        present_rows = int(rows_with_path[path])
        entry: dict[str, Any] = {
            "path": path,
            "row_denominator": rows_seen,
            "rows_present": present_rows,
            "rows_absent": rows_seen - present_rows,
            "value_occurrences": int(sum(value_shapes[path].values())),
            "value_type_counts": {
                key: int(value) for key, value in sorted(value_types[path].items())
            },
            "value_shape_counts": {
                key: int(value) for key, value in sorted(value_shapes[path].items())
            },
        }
        if path in contract_boolean_states:
            states = contract_boolean_states[path]
            entry["expected_type"] = "boolean"
            entry["contract_state_counts"] = {
                key: int(states[key])
                for key in ("missing", "null", "boolean_true", "boolean_false", "malformed_type")
            }
            if sum(entry["contract_state_counts"].values()) != rows_seen:
                raise RawMiscSchemaError(f"{family}: boolean contract states do not reconcile")
        if present_rows + entry["rows_absent"] != rows_seen:
            raise RawMiscSchemaError(f"{family}: row-presence counts do not reconcile")
        if sum(entry["value_shape_counts"].values()) != entry["value_occurrences"]:
            raise RawMiscSchemaError(f"{family}: value-shape counts do not reconcile")
        fields.append(entry)

    return {
        "rows": rows_seen,
        "observed_field_path_count": len(fields),
        "field_paths_truncated": False,
        "field_paths": fields,
    }


def _read_pinned_manifest(source_dir: Path) -> tuple[dict[str, Any], str]:
    manifest_path = Path(source_dir) / "manifest.json"
    if not manifest_path.is_file():
        raise RawMiscSchemaError("Full-corpus artifact is missing manifest.json")
    digest = sha256_file(manifest_path)
    if digest != PINNED_MANIFEST_SHA256:
        raise RawMiscSchemaError("Manifest SHA-256 differs from the pinned report receipt")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise RawMiscSchemaError("manifest.json is not valid UTF-8 JSON") from error
    if manifest.get("archive", {}).get("sha256") != PINNED_ARCHIVE_SHA256:
        raise RawMiscSchemaError("Artifact does not reference the pinned source archive")
    return manifest, digest


def _iter_family_records(parquet_path: Path, *, family: str, expected_rows: int):
    try:
        import pyarrow as pa
        import pyarrow.parquet as pq
    except ImportError as error:
        raise RawMiscSchemaError("pyarrow==18.1.0 is required for the pinned Parquet read") from error

    parquet = pq.ParquetFile(parquet_path)
    if parquet.metadata.num_rows != expected_rows:
        raise RawMiscSchemaError(f"{family}: Parquet metadata row count differs from pinned denominator")
    if ORIGINAL_JSON_COLUMN not in parquet.schema_arrow.names:
        raise RawMiscSchemaError(f"{family}: original_json column is missing")
    original_type = parquet.schema_arrow.field(ORIGINAL_JSON_COLUMN).type
    if not pa.types.is_string(original_type):
        raise RawMiscSchemaError(f"{family}: original_json column is not UTF-8 string data")

    rows_seen = 0
    for batch in parquet.iter_batches(batch_size=8192, columns=[ORIGINAL_JSON_COLUMN]):
        for raw_json in batch.column(0).to_pylist():
            if not isinstance(raw_json, str):
                raise RawMiscSchemaError(f"{family}: original_json is not a string")
            try:
                record = json.loads(raw_json, parse_constant=_parse_constant)
            except json.JSONDecodeError as error:
                raise RawMiscSchemaError(f"{family}: malformed original_json during schema census") from error
            if not isinstance(record, dict):
                raise RawMiscSchemaError(f"{family}: original_json root is not an object")
            rows_seen += 1
            yield record
    if rows_seen != expected_rows:
        raise RawMiscSchemaError(f"{family}: iterated row count differs from pinned denominator")


def build_report(artifact_dir: Path) -> dict[str, Any]:
    source_dir = Path(artifact_dir)
    manifest, manifest_sha256 = _read_pinned_manifest(source_dir)
    parquet_meta = manifest.get("parquet", {})
    family_totals = manifest.get("totals", {}).get("family_counts", {})
    if not isinstance(parquet_meta, dict) or not isinstance(family_totals, dict):
        raise RawMiscSchemaError("Pinned manifest is missing Parquet family inventory")

    families: dict[str, Any] = {}
    source_files: dict[str, Any] = {}
    for family in TARGET_FAMILIES:
        info = parquet_meta.get(family)
        if not isinstance(info, dict):
            raise RawMiscSchemaError(f"{family}: pinned Parquet descriptor is missing")
        expected_rows = EXPECTED_FAMILY_ROWS[family]
        if family_totals.get(family) != expected_rows or info.get("rows") != expected_rows:
            raise RawMiscSchemaError(f"{family}: manifest row count differs from pinned denominator")
        path_name = info.get("path")
        if not isinstance(path_name, str) or Path(path_name).name != path_name:
            raise RawMiscSchemaError(f"{family}: unsafe Parquet path")
        path = source_dir / path_name
        if not path.is_file():
            raise RawMiscSchemaError(f"{family}: Parquet file is missing")
        actual_bytes = path.stat().st_size
        actual_sha256 = sha256_file(path)
        if actual_bytes != info.get("bytes") or actual_sha256 != info.get("sha256"):
            raise RawMiscSchemaError(f"{family}: Parquet size/SHA-256 mismatch")
        families[family] = summarize_family_records(
            _iter_family_records(path, family=family, expected_rows=expected_rows),
            family=family,
            expected_rows=expected_rows,
        )
        source_files[family] = {
            "rows": expected_rows,
            "bytes": actual_bytes,
            "sha256": actual_sha256,
        }

    return {
        "schema": SCHEMA,
        "source": {
            "workflow_run_id": PINNED_SOURCE_RUN_ID,
            "source_head_sha": PINNED_SOURCE_HEAD_SHA,
            "source_archive_sha256": PINNED_ARCHIVE_SHA256,
            "parser_manifest_sha256": manifest_sha256,
            "analysis_code_sha256": sha256_file(Path(__file__)),
            "family_files": source_files,
        },
        "families": families,
        "scope": {
            "families": list(TARGET_FAMILIES),
            "raw_values_emitted": False,
            "identifiers_or_names_emitted": False,
            "unknown_or_dynamic_object_keys": "collapsed_to_{redacted_key}",
            "field_path_inventory_truncated": False,
            "row_presence_is_distinct_from_nested_value_occurrence": True,
        },
        "limitations": [
            "This is a historical source-shape inventory, not current-client evidence or an authenticated state contract.",
            "Only allowlisted static key names are emitted; unknown and dynamic keys are collapsed to a generic placeholder.",
            "Value-shape counts are occurrence counts; repeated nested array elements can make them exceed the row denominator.",
            "Row presence/absence is counted once per row for each sanitized path.",
            "Known raw autoplay boolean paths separately report missing, null, true, false and malformed-type row states; this is not server permission evidence.",
            "Unobserved paths are not proof that a field cannot exist in another source version.",
            "No raw values, identifiers, participant names, credentials or source rows are emitted.",
        ],
    }


def render_markdown(report: dict[str, Any]) -> str:
    source = report["source"]
    lines = [
        "# Pinned raw/misc schema-presence census",
        "",
        "Aggregate-only historical inventory. No source values, identifiers or participant names are emitted.",
        "",
        f"- Source run: {source['workflow_run_id']}",
        f"- Source archive SHA-256: {source['source_archive_sha256']}",
        f"- Parser manifest SHA-256: {source['parser_manifest_sha256']}",
        "",
        "## Family coverage",
        "",
        "| Family | Rows | Observed sanitized paths | File bytes | Parquet SHA-256 |",
        "|---|---:|---:|---:|---|",
    ]
    for family in TARGET_FAMILIES:
        info = report["families"][family]
        file_info = source["family_files"][family]
        lines.append(
            f"| {family} | {info['rows']:,} | {info['observed_field_path_count']:,} | "
            f"{file_info['bytes']:,} | {file_info['sha256']} |"
        )
    lines.extend([
        "",
        "## Field-path row presence and value shapes",
        "",
        "Rows present/absent use the family row denominator and count each path at most once per row. "
        "Value-type/shape counts are occurrence counts; nested array elements can repeat a path within one row.",
        "",
        "| Family | Sanitized path | Rows present | Rows absent | Value occurrences | Type / shape counts |",
        "|---|---|---:|---:|---:|---|",
    ])
    for family in TARGET_FAMILIES:
        for field in report["families"][family]["field_paths"]:
            shapes = ", ".join(
                f"{key}={value:,}" for key, value in field["value_shape_counts"].items()
            ) or "none"
            lines.append(
                f"| {family} | {field['path']} | {field['rows_present']:,} | "
                f"{field['rows_absent']:,} | {field['value_occurrences']:,} | {shapes} |"
            )
    lines.extend(["", "## Interpretation limits", ""])
    lines.extend(f"- {item}" for item in report["limitations"])
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--markdown", required=True, type=Path)
    args = parser.parse_args()
    try:
        report = build_report(args.artifact_dir)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.markdown.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        args.markdown.write_text(render_markdown(report) + "\n", encoding="utf-8")
    except (RawMiscSchemaError, OSError) as error:
        print(f"Raw/misc schema census failed: {error}", file=sys.stderr)
        return 1
    print(
        "Censused pinned raw/misc families: "
        f"{report['families']['raw']['rows']:,} raw rows, "
        f"{report['families']['misc']['rows']:,} misc rows; aggregate-only."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
