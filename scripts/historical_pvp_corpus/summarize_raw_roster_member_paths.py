#!/usr/bin/env python3
"""Aggregate-only census of non-effect raw team-roster member paths.

Consumes the accepted sanitized raw/misc schema receipt only. It does not
re-read Parquet or emit source values, roster keys, usernames, IDs or hashes.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

SCHEMA = "veyra.historical_pvp_raw_roster_member_crosswalk.v1"
INPUT_SCHEMA = "veyra.historical_pvp_raw_misc_schema_presence.v1"
SOURCE_RUN_ID = 47816824681
INPUT_RECEIPT_RUN_ID = 48128271294
INPUT_RECEIPT_ARTIFACT_ID = 16198699041
RAW_ROWS = 42_296
SIDE_OBJECT_OCCURRENCES = {"ally": 53_305, "enemy": 53_263}
SIDES = ("ally", "enemy")
MEMBER_NAMES = (
    "advanced_class_name", "advanced_class_slug", "advanced_resource",
    "advanced_resource_max", "advanced_resource_name", "alive", "damage_dealt",
    "effect_badge", "hp", "hp_max", "key", "npc_id", "role", "shield",
    "slot", "tokens", "username",
)
REDACTED_MEMBER = "{redacted_key}"
ALLOWED_TYPES = frozenset(("array", "boolean", "malformed", "null", "number", "object", "string"))
ALLOWED_SHAPES = frozenset((
    "boolean_false", "boolean_true", "empty_array", "empty_object", "empty_string",
    "malformed_nonfinite_number", "malformed_nonstandard_number", "malformed_other_type",
    "nonempty_array", "nonempty_object", "nonempty_string", "null",
    "number_negative", "number_positive", "number_zero",
))


class RosterMemberCensusError(ValueError):
    """Raised when the accepted aggregate receipt violates the roster census contract."""


def _count(value: Any, label: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or value < 0:
        raise RosterMemberCensusError(f"{label} must be a nonnegative integer")
    return value


def _validate_entry(entry: Any, *, denominator: int, label: str) -> dict[str, Any]:
    if not isinstance(entry, dict):
        raise RosterMemberCensusError(f"{label} path entry must be an object")
    path = entry.get("path")
    if not isinstance(path, str) or not path.startswith("d.state.teams."):
        raise RosterMemberCensusError(f"{label} path is outside the fixed roster path family")
    rows = _count(entry.get("row_denominator"), f"{label} row denominator")
    present = _count(entry.get("rows_present"), f"{label} rows present")
    absent = _count(entry.get("rows_absent"), f"{label} rows absent")
    occurrences = _count(entry.get("value_occurrences"), f"{label} occurrences")
    if rows != denominator or present + absent != denominator:
        raise RosterMemberCensusError(f"{label} row-presence denominator does not reconcile")
    if occurrences < present:
        raise RosterMemberCensusError(f"{label} nested occurrence count is below row presence")
    types, shapes = entry.get("value_type_counts"), entry.get("value_shape_counts")
    if not isinstance(types, dict) or not isinstance(shapes, dict) or not types or not shapes:
        raise RosterMemberCensusError(f"{label} type/shape counts must be nonempty objects")
    if any(key not in ALLOWED_TYPES for key in types):
        raise RosterMemberCensusError(f"{label} contains an unsupported type label")
    if any(key not in ALLOWED_SHAPES for key in shapes):
        raise RosterMemberCensusError(f"{label} contains an unsupported shape label")
    clean_types = {key: _count(value, f"{label} type count") for key, value in sorted(types.items())}
    clean_shapes = {key: _count(value, f"{label} shape count") for key, value in sorted(shapes.items())}
    if sum(clean_types.values()) != occurrences or sum(clean_shapes.values()) != occurrences:
        raise RosterMemberCensusError(f"{label} type/shape occurrence counts do not reconcile")
    if len(clean_types) != 1:
        raise RosterMemberCensusError(f"{label} has mixed type states outside this receipt contract")
    return {
        "path": path,
        "row_denominator": rows,
        "rows_present": present,
        "rows_absent": absent,
        "value_occurrences": occurrences,
        "value_type_counts": clean_types,
        "value_shape_counts": clean_shapes,
    }


def build_report(receipt: dict[str, Any], *, verify_pinned: bool = True) -> dict[str, Any]:
    if not isinstance(receipt, dict) or receipt.get("schema") != INPUT_SCHEMA:
        raise RosterMemberCensusError("input is not the accepted raw/misc schema receipt")
    source, scope, families = receipt.get("source"), receipt.get("scope"), receipt.get("families")
    if not isinstance(source, dict) or not isinstance(scope, dict) or not isinstance(families, dict):
        raise RosterMemberCensusError("input receipt is missing source, scope or family metadata")
    if scope.get("raw_values_emitted") is not False or scope.get("identifiers_or_names_emitted") is not False:
        raise RosterMemberCensusError("input receipt is not explicitly aggregate-only")
    if scope.get("field_path_inventory_truncated") is not False:
        raise RosterMemberCensusError("input receipt path inventory is truncated or unspecified")
    if scope.get("unknown_or_dynamic_object_keys") != "collapsed_to_{redacted_key}":
        raise RosterMemberCensusError("input receipt does not preserve established dynamic-key redaction")
    raw = families.get("raw")
    if not isinstance(raw, dict) or not isinstance(raw.get("field_paths"), list):
        raise RosterMemberCensusError("input receipt is missing raw field paths")
    if raw.get("field_paths_truncated") is not False:
        raise RosterMemberCensusError("raw field-path inventory is truncated or unspecified")
    rows = _count(raw.get("rows"), "raw rows")
    if verify_pinned and (
        rows != RAW_ROWS
        or source.get("workflow_run_id") != SOURCE_RUN_ID
        or source.get("family_files", {}).get("raw", {}).get("rows") != RAW_ROWS
    ):
        raise RosterMemberCensusError("raw family row count or source run differs from accepted pinned receipt")

    entries = {}
    for entry in raw["field_paths"]:
        if not isinstance(entry, dict) or not isinstance(entry.get("path"), str):
            raise RosterMemberCensusError("raw field path entry is malformed")
        if entry["path"] in entries:
            raise RosterMemberCensusError("duplicate raw field path")
        entries[entry["path"]] = entry

    side_reports = {}
    for side in SIDES:
        base = f"d.state.teams.{side}.players_by_num"
        roster_prefix = base + "." + REDACTED_MEMBER
        root = _validate_entry(entries.get(base), denominator=rows, label=f"{side} players_by_num")
        objects = _validate_entry(entries.get(roster_prefix), denominator=rows, label=f"{side} roster-object path")
        if root["rows_present"] != rows or root["value_occurrences"] != rows:
            raise RosterMemberCensusError(f"{side} players_by_num root counts differ from the family denominator")
        if verify_pinned and objects["value_occurrences"] != SIDE_OBJECT_OCCURRENCES[side]:
            raise RosterMemberCensusError(f"{side} roster-object occurrence count differs from pinned receipt")

        members = {}
        for member in MEMBER_NAMES + (REDACTED_MEMBER,):
            path = roster_prefix + "." + member
            entry = _validate_entry(entries.get(path), denominator=rows, label=f"{side}.{member}")
            if entry["rows_present"] != rows or entry["rows_absent"] != 0:
                raise RosterMemberCensusError(f"{side}.{member} row-presence counts differ from pinned receipt")
            if entry["value_occurrences"] != objects["value_occurrences"]:
                raise RosterMemberCensusError(f"{side}.{member} occurrences differ from roster-object occurrences")
            members[member] = entry

        for path in entries:
            if not path.startswith(roster_prefix + "."):
                continue
            suffix = path[len(roster_prefix) + 1:]
            if suffix == "effects" or suffix.startswith("effects.") or suffix.startswith("effects[]"):
                continue
            if suffix not in MEMBER_NAMES and suffix != REDACTED_MEMBER:
                raise RosterMemberCensusError(f"{side} has an unclassified roster member path")

        side_reports[side] = {
            "players_by_num_root": root,
            "roster_object_path": objects,
            "roster_object_occurrences": objects["value_occurrences"],
            "member_path_count_including_redacted_member": len(members),
            "named_member_path_count": len(MEMBER_NAMES),
            "members": members,
        }

    token_max_paths = [
        path for path in entries
        if any(path.startswith(f"d.state.teams.{side}.players_by_num.") for side in SIDES)
        and path.endswith(".tokens_max")
    ]
    return {
        "schema": SCHEMA,
        "input_receipt": {
            "artifact_id": INPUT_RECEIPT_ARTIFACT_ID if verify_pinned else None,
            "workflow_run_id": INPUT_RECEIPT_RUN_ID if verify_pinned else None,
            "source_workflow_run_id": source.get("workflow_run_id"),
            "source_archive_sha256": source.get("source_archive_sha256"),
            "parser_manifest_sha256": source.get("parser_manifest_sha256"),
            "raw_rows": rows,
            "raw_file_bytes": source.get("family_files", {}).get("raw", {}).get("bytes"),
            "raw_file_sha256": source.get("family_files", {}).get("raw", {}).get("sha256"),
        },
        "scope": {
            "family": "raw",
            "row_denominator_unit": "raw snapshot rows",
            "nested_occurrence_denominator": "roster-object member value occurrences across redacted slots",
            "sides": list(SIDES),
            "included_members": list(MEMBER_NAMES),
            "dynamic_member_path": REDACTED_MEMBER,
            "effects_subtree_included": False,
            "raw_values_emitted": False,
            "identifiers_or_names_emitted": False,
            "roster_slot_keys_recovered": False,
            "cross_family_join_performed": False,
            "semantics_inferred": False,
        },
        "summary": {
            "raw_snapshot_rows": rows,
            "roster_object_occurrences_by_side": {
                side: side_reports[side]["roster_object_occurrences"] for side in SIDES
            },
            "named_member_paths_per_side": len(MEMBER_NAMES),
            "redacted_dynamic_member_paths_per_side": 1,
            "token_max_path_observed": bool(token_max_paths),
        },
        "sides": side_reports,
        "limitations": [
            "Member rows_present counts are snapshot-level presence marginals; nested occurrences count values across roster objects and are not unique actors.",
            "Equal nested-occurrence totals do not prove that different member paths co-occur on the same individual object; no per-object joins or source values are published.",
            "The parent players_by_num map key is dynamic and redacted. The explicit numeric member named slot is separate; no equality with the hidden map key is inferred.",
            "A raw roster field is not authenticated viewer ownership, permission, teammate/opponent private inventory, persistent combat-stat authority or server action acceptance.",
            "The raw shield member is an aggregate display observation, not the source-owned shield-layer ledger; no layer identity, applier, recipient, clock or expiry is inferred.",
            "The roster damage_dealt member is not joined to per-exchange formula snapshots; same-suffix fields across source families are not treated as the same observation.",
            "Unknown dynamic member names remain collapsed to {redacted_key}; no source value, raw identifier, identifier hash or account/player name is emitted.",
            "Path presence and type/shape counts do not establish formulas, current legality or mechanics support.",
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-json", type=Path, required=True)
    parser.add_argument("--output-json", type=Path, required=True)
    args = parser.parse_args()
    try:
        receipt = json.loads(args.input_json.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise RosterMemberCensusError("input receipt is not valid UTF-8 JSON") from error
    report = build_report(receipt)
    args.output_json.parent.mkdir(parents=True, exist_ok=True)
    args.output_json.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except RosterMemberCensusError as error:
        print(f"raw roster member census: {error}", file=__import__("sys").stderr)
        raise SystemExit(2)
