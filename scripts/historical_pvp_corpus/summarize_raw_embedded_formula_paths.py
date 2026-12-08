#!/usr/bin/env python3
"""Aggregate-only path census for raw snapshot embedded formula objects.

Consumes the accepted sanitized raw/misc schema receipt only; it never rereads
Parquet or emits source values, dynamic keys, account/player/match identifiers.
"""
from __future__ import annotations
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
from typing import Any

SCHEMA = "veyra.historical_pvp_raw_embedded_formula_path_census.v1"
INPUT_SCHEMA = "veyra.historical_pvp_raw_misc_schema_presence.v1"
FORMULA_PREFIX = "d.state.new_logs[].details.formula"
EXPECTED_RECEIPT_SHA256 = "90a46099a994a21ca77dd90c37e51b743cce47ed5e40a1f73285615ac3bcb714"
EXPECTED_RECEIPT_ARTIFACT_ID = 16198699041
EXPECTED_RECEIPT_RUN_ID = 48128271294
EXPECTED_SOURCE_RUN_ID = 47816824681
EXPECTED_SOURCE_ARCHIVE_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
EXPECTED_MANIFEST_SHA256 = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
EXPECTED_SOURCE_HEAD_SHA = "b517c73391f62faa79464558abb8dbaeb3dc956a"
EXPECTED_RAW_ROWS = 42_296
EXPECTED_RAW_BYTES = 25_628_590
EXPECTED_RAW_SHA256 = "766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c"
EXPECTED_RAW_PATHS = 373
EXPECTED_FORMULA_PATHS = 196
EXPECTED_FORMULA_ROOT_ROWS = 9_393
EXPECTED_FORMULA_ROOT_OCCURRENCES = 297_522
EXPECTED_TYPE_PATH_COUNTS = {"array": 2, "boolean": 4, "number": 179, "object": 1, "string": 10}
ALLOWED_TYPES = frozenset(("array", "boolean", "malformed", "null", "number", "object", "string"))
ALLOWED_SHAPES = frozenset((
    "boolean_false", "boolean_true", "empty_array", "empty_object", "empty_string",
    "malformed_nonfinite_number", "malformed_nonstandard_number", "malformed_other_type",
    "nonempty_array", "nonempty_object", "nonempty_string", "null",
    "number_negative", "number_positive", "number_zero",
))


class FormulaPathCensusError(ValueError):
    """Raised when the pinned sanitized schema receipt fails its contract."""


def _is_count(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def _count(value: Any, label: str) -> int:
    if not _is_count(value):
        raise FormulaPathCensusError(f"{label} must be a nonnegative integer")
    return value


def _safe_path(path: Any) -> str:
    if not isinstance(path, str) or not path.startswith(FORMULA_PREFIX):
        raise FormulaPathCensusError("formula member path is outside the allowlisted subtree")
    if path != FORMULA_PREFIX and not path.startswith(FORMULA_PREFIX + "."):
        raise FormulaPathCensusError("formula member path has an invalid boundary")
    if path == FORMULA_PREFIX:
        suffix = ""
    else:
        suffix = path[len(FORMULA_PREFIX) + 1:]
        if not suffix or not re.fullmatch(r"[A-Za-z0-9_{}]+(?:\[\])?(?:\.[A-Za-z0-9_{}]+(?:\[\])?)*", suffix):
            raise FormulaPathCensusError("formula member path contains an invalid separator or non-schema character")
    if ("{" in suffix and suffix.count("{redacted_key}") != suffix.count("{")) or (
        "}" in suffix and suffix.count("{redacted_key}") != suffix.count("}")
    ):
        raise FormulaPathCensusError("unknown formula member keys must remain redacted")
    return path


def _field(entry: Any, denominator: int) -> dict[str, Any]:
    if not isinstance(entry, dict):
        raise FormulaPathCensusError("formula field entry must be an object")
    path = _safe_path(entry.get("path"))
    row_denominator = _count(entry.get("row_denominator"), f"{path} row denominator")
    present = _count(entry.get("rows_present"), f"{path} rows_present")
    absent = _count(entry.get("rows_absent"), f"{path} rows_absent")
    occurrences = _count(entry.get("value_occurrences"), f"{path} value_occurrences")
    if row_denominator != denominator or present + absent != denominator:
        raise FormulaPathCensusError(f"{path}: row-presence denominator does not reconcile")
    if occurrences < present:
        raise FormulaPathCensusError(f"{path}: nested occurrences cannot be below row presence")
    types, shapes = entry.get("value_type_counts"), entry.get("value_shape_counts")
    if not isinstance(types, dict) or not isinstance(shapes, dict) or not types or not shapes:
        raise FormulaPathCensusError(f"{path}: type/shape counts must be nonempty objects")
    if any(k not in ALLOWED_TYPES for k in types):
        raise FormulaPathCensusError(f"{path}: unexpected JSON type label")
    if any(k not in ALLOWED_SHAPES for k in shapes):
        raise FormulaPathCensusError(f"{path}: unexpected value-shape label")
    type_counts = {k: _count(v, f"{path} type count") for k, v in sorted(types.items())}
    shape_counts = {k: _count(v, f"{path} shape count") for k, v in sorted(shapes.items())}
    if sum(type_counts.values()) != occurrences or sum(shape_counts.values()) != occurrences:
        raise FormulaPathCensusError(f"{path}: nested occurrence counts do not reconcile")
    if len(type_counts) != 1:
        raise FormulaPathCensusError(f"{path}: mixed JSON types are outside the pinned receipt contract")
    suffix = path[len(FORMULA_PREFIX):].lstrip(".")
    return {
        "path": path, "member": suffix if suffix else "<formula-root>",
        "row_denominator": denominator, "rows_present": present, "rows_absent": absent,
        "value_occurrences": occurrences, "value_type_counts": type_counts,
        "value_shape_counts": shape_counts,
    }


def build_report(receipt: dict[str, Any], *, verify_pinned: bool = True) -> dict[str, Any]:
    if not isinstance(receipt, dict) or receipt.get("schema") != INPUT_SCHEMA:
        raise FormulaPathCensusError("input is not the accepted raw/misc schema receipt")
    source, scope, families = receipt.get("source"), receipt.get("scope"), receipt.get("families")
    if not isinstance(source, dict) or not isinstance(scope, dict) or not isinstance(families, dict):
        raise FormulaPathCensusError("input receipt is missing source, scope or family metadata")
    if scope.get("raw_values_emitted") is not False or scope.get("identifiers_or_names_emitted") is not False:
        raise FormulaPathCensusError("input receipt is not explicitly aggregate-only")
    if scope.get("field_path_inventory_truncated") is not False:
        raise FormulaPathCensusError("input receipt path inventory is truncated or unspecified")
    if scope.get("unknown_or_dynamic_object_keys") != "collapsed_to_{redacted_key}":
        raise FormulaPathCensusError("input receipt does not collapse unknown/dynamic object keys")
    raw = families.get("raw")
    family_files = source.get("family_files")
    raw_file = family_files.get("raw") if isinstance(family_files, dict) else None
    if not isinstance(raw, dict) or not isinstance(raw_file, dict):
        raise FormulaPathCensusError("input receipt is missing raw family metadata")
    denominator = _count(raw.get("rows"), "raw family rows")
    raw_paths = raw.get("field_paths")
    if not isinstance(raw_paths, list) or raw.get("field_paths_truncated") is not False:
        raise FormulaPathCensusError("raw field-path inventory is missing or truncated")
    if raw.get("observed_field_path_count") != len(raw_paths):
        raise FormulaPathCensusError("raw observed-field count differs from the supplied path list")
    if verify_pinned:
        expected_source = {
            "workflow_run_id": EXPECTED_SOURCE_RUN_ID,
            "source_archive_sha256": EXPECTED_SOURCE_ARCHIVE_SHA256,
            "parser_manifest_sha256": EXPECTED_MANIFEST_SHA256,
            "source_head_sha": EXPECTED_SOURCE_HEAD_SHA,
            "analysis_code_sha256": "5f2aa9ae201a71b2fcc22efcc14841abb3b471e68ee2387b8b42982dd25074f1",
        }
        for key, expected in expected_source.items():
            if source.get(key) != expected:
                raise FormulaPathCensusError(f"input receipt {key} differs from pinned source identity")
        expected_file = {"rows": EXPECTED_RAW_ROWS, "bytes": EXPECTED_RAW_BYTES, "sha256": EXPECTED_RAW_SHA256}
        for key, expected in expected_file.items():
            if raw_file.get(key) != expected:
                raise FormulaPathCensusError(f"raw source file {key} differs from pinned identity")
        if denominator != EXPECTED_RAW_ROWS or len(raw_paths) != EXPECTED_RAW_PATHS:
            raise FormulaPathCensusError("raw family denominator or path count differs from pinned receipt")

    formula_entries = [
        entry for entry in raw_paths
        if isinstance(entry, dict) and isinstance(entry.get("path"), str)
        and (entry["path"] == FORMULA_PREFIX or entry["path"].startswith(FORMULA_PREFIX + "."))
    ]
    if verify_pinned and len(formula_entries) != EXPECTED_FORMULA_PATHS:
        raise FormulaPathCensusError("formula subtree path count differs from pinned receipt")
    fields = sorted((_field(item, denominator) for item in formula_entries), key=lambda item: item["path"])
    if not fields or len({item["path"] for item in fields}) != len(fields):
        raise FormulaPathCensusError("formula subtree is empty or contains duplicate paths")
    root = next((item for item in fields if item["path"] == FORMULA_PREFIX), None)
    if root is None:
        raise FormulaPathCensusError("formula object root is missing")
    if verify_pinned and (root["rows_present"] != EXPECTED_FORMULA_ROOT_ROWS or
                          root["value_occurrences"] != EXPECTED_FORMULA_ROOT_OCCURRENCES):
        raise FormulaPathCensusError("formula root presence or nested occurrence count differs from pinned receipt")

    types, signatures = Counter(), Counter()
    for item in fields:
        types[next(iter(item["value_type_counts"]))] += 1
        signatures[(tuple(item["value_type_counts"]), tuple(item["value_shape_counts"]))] += 1
    path_types = {k: int(v) for k, v in sorted(types.items())}
    if verify_pinned and path_types != EXPECTED_TYPE_PATH_COUNTS:
        raise FormulaPathCensusError("formula path JSON-type distribution differs from pinned receipt")
    redacted = [item for item in fields if "{redacted_key}" in item["path"]]
    summary = {
        "rows": denominator,
        "formula_object_rows_present": root["rows_present"],
        "formula_object_rows_absent": root["rows_absent"],
        "formula_object_nested_occurrences": root["value_occurrences"],
        "field_path_count_including_root": len(fields),
        "leaf_member_path_count": len(fields) - 1,
        "path_counts_by_json_type": path_types,
        "distinct_type_shape_signature_count": len(signatures),
        "signature_path_counts": [
            {"json_types": list(kinds), "value_shapes": list(shapes), "path_count": int(count)}
            for (kinds, shapes), count in sorted(signatures.items())
        ],
        "paths_with_redacted_dynamic_member": len(redacted),
        "redacted_member_value_occurrences": sum(item["value_occurrences"] for item in redacted),
    }
    return {
        "schema": SCHEMA,
        "input_receipt": {
            "artifact_id": EXPECTED_RECEIPT_ARTIFACT_ID if verify_pinned else None,
            "workflow_run_id": EXPECTED_RECEIPT_RUN_ID if verify_pinned else None,
            "input_json_sha256": EXPECTED_RECEIPT_SHA256 if verify_pinned else None,
            "source_workflow_run_id": source.get("workflow_run_id"),
            "source_archive_sha256": source.get("source_archive_sha256"),
            "parser_manifest_sha256": source.get("parser_manifest_sha256"),
            "source_head_sha": source.get("source_head_sha"),
            "raw_file_rows": raw_file.get("rows"), "raw_file_bytes": raw_file.get("bytes"),
            "raw_file_sha256": raw_file.get("sha256"),
            "schema_analyzer_sha256": source.get("analysis_code_sha256"),
        },
        "scope": {
            "family": "raw", "path_prefix": FORMULA_PREFIX,
            "row_denominator_unit": "raw snapshot rows",
            "nested_occurrence_denominator": "source JSON value occurrences at each path; not distinct events",
            "unknown_or_dynamic_object_keys": "collapsed_to_{redacted_key}",
            "raw_values_emitted": False, "identifiers_or_names_emitted": False,
            "family_joins_performed": False, "formula_semantics_inferred": False,
        },
        "summary": summary, "field_paths": fields,
        "limitations": [
            "Raw snapshot row presence and nested value occurrences are different denominators; one snapshot can contain many log/formula occurrences.",
            "This is descriptive schema evidence only; field names and type/shape signatures do not establish semantic meaning or formula parity.",
            "Unknown/dynamic object keys remain collapsed to the redacted marker; original names and values are not reconstructed.",
            "No row-level event body, values, player/account/match IDs, ID hashes, actor/log joins or chronology are emitted or inferred.",
            "This report does not classify formula fields as supported mechanics or change runtime, candidate, permission or release behavior.",
        ],
    }


def render_markdown(report: dict[str, Any]) -> str:
    summary, receipt = report["summary"], report["input_receipt"]
    tick = chr(96)
    lines = [
        "# Raw snapshot embedded event-formula path census", "",
        "**Status:** complete sanitized raw-family schema-path accounting; not formula semantics or parity.", "",
        "## Pinned input and scope", "",
        f"- Accepted raw/misc schema artifact: {tick}{receipt['artifact_id']}{tick} from run [#{receipt['workflow_run_id']}](https://github.com/AEG-1/veyra-model/actions/runs/{receipt['workflow_run_id']})",
        f"- Input JSON SHA-256: {tick}{receipt['input_json_sha256']}{tick}",
        f"- Source Parquet run: [#{receipt['source_workflow_run_id']}](https://github.com/AEG-1/veyra-model/actions/runs/{receipt['source_workflow_run_id']}); raw family {receipt['raw_file_rows']:,} rows, {receipt['raw_file_bytes']:,} bytes, SHA-256 {tick}{receipt['raw_file_sha256']}{tick}",
        f"- Source archive SHA-256: {tick}{receipt['source_archive_sha256']}{tick}; parser manifest SHA-256: {tick}{receipt['parser_manifest_sha256']}{tick}",
        f"- Input field-path analyzer SHA-256: {tick}{receipt['schema_analyzer_sha256']}{tick}",
        "- Input is the accepted sanitized receipt only; no Parquet read, conversion or additional corpus download occurs.", "",
        "## Bounded result", "",
        f"The prefix {tick}{FORMULA_PREFIX}{tick} has **{summary['field_path_count_including_root']} paths including the object root** and **{summary['leaf_member_path_count']} member/item paths**. Its root occurs on {summary['formula_object_rows_present']:,} of {summary['rows']:,} raw snapshot rows ({summary['formula_object_rows_absent']:,} absent) and contains {summary['formula_object_nested_occurrences']:,} nested formula objects.",
        "", "| Distinct path JSON type | Paths |", "|---|---:|",
    ]
    for kind, count in summary["path_counts_by_json_type"].items():
        lines.append(f"| {tick}{kind}{tick} | {count:,} |")
    lines += [
        "",
        f"There are {summary['distinct_type_shape_signature_count']} distinct type/shape signatures. {summary['paths_with_redacted_dynamic_member']} dynamic-key path remains collapsed and accounts for {summary['redacted_member_value_occurrences']:,} nested numeric occurrences; its original member name is unavailable.",
        "",
        "**Denominator warning:** per-path rows-present counts raw snapshot rows containing that path. Value-occurrence counts measure nested occurrences and can be larger; sums across paths are not event counts, and path co-occurrence is not asserted.",
        "", "## Complete sanitized member/path inventory", "",
        "All formula subtree paths in the non-truncated accepted receipt are listed below. Values are not included.",
        "", f"| Member path | Rows present / {summary['rows']:,} | Rows absent | Nested value occurrences | JSON type | Value-shape counts |",
        "|---|---:|---:|---:|---|---|",
    ]
    for item in report["field_paths"]:
        types = ", ".join(f"{k}={v:,}" for k, v in item["value_type_counts"].items())
        shapes = ", ".join(f"{k}={v:,}" for k, v in item["value_shape_counts"].items())
        lines.append(f"| {tick}{item['member'].replace('|', chr(92) + '|')}{tick} | {item['rows_present']:,} | {item['rows_absent']:,} | {item['value_occurrences']:,} | {types} | {shapes} |")
    lines += [
        "", "## Interpretation limits", "",
        *[f"- {value}" for value in report["limitations"]], "",
        "The separate [log-family effect/proc/duration crosswalk](PLAN07_EFFECT_PROC_DURATION_CROSSWALK.md) covers selected log-family formula paths. Similar suffixes here are raw snapshot observations, not a join to those logs or proof of same event/source version.", "",
    ]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-json", type=Path, required=True)
    parser.add_argument("--output-json", type=Path, required=True)
    parser.add_argument("--markdown", type=Path, required=True)
    args = parser.parse_args()
    raw_bytes = args.input_json.read_bytes()
    if hashlib.sha256(raw_bytes).hexdigest() != EXPECTED_RECEIPT_SHA256:
        raise FormulaPathCensusError("input JSON SHA-256 differs from accepted aggregate receipt")
    try:
        receipt = json.loads(raw_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise FormulaPathCensusError("input receipt is not valid UTF-8 JSON") from error
    report = build_report(receipt)
    args.output_json.parent.mkdir(parents=True, exist_ok=True)
    args.markdown.parent.mkdir(parents=True, exist_ok=True)
    args.output_json.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    args.markdown.write_text(render_markdown(report), encoding="utf-8")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except FormulaPathCensusError as error:
        print(f"raw embedded formula census: {error}", file=__import__("sys").stderr)
        raise SystemExit(2)
