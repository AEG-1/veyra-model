#!/usr/bin/env python3
"""Aggregate-only same-object signatures for pinned historical roster effects.

Only fixed R244 member names, source-state labels, side labels and count buckets
are emitted. Effect keys, names, values, roster slot keys and identifiers are not.
"""
from __future__ import annotations
import argparse
from collections import Counter
import json
import math
from pathlib import Path
import sys
from typing import Any, Iterable

try:
    from .audit_raw_privacy import PINNED_ARCHIVE_SHA256, PINNED_SOURCE_HEAD_SHA, PINNED_SOURCE_RUN_ID, sha256_file
    from .summarize_raw_misc_schema import EXPECTED_FAMILY_ROWS, RawMiscSchemaError, _iter_family_records, _read_pinned_manifest
except ImportError:
    from audit_raw_privacy import PINNED_ARCHIVE_SHA256, PINNED_SOURCE_HEAD_SHA, PINNED_SOURCE_RUN_ID, sha256_file
    from summarize_raw_misc_schema import EXPECTED_FAMILY_ROWS, RawMiscSchemaError, _iter_family_records, _read_pinned_manifest

SCHEMA = "veyra.historical_pvp_raw_effect_object_signatures.v2"
EFFECT_SOURCE_FIELDS = ("key", "kind", "label", "turns", "value")
SIDES = ("ally", "enemy")
MAX_SIGNATURES = 2048
FOCUSED_EFFECT_LABEL_TOKENS = {"aegis_intervention": "Aegis Intervention"}
MATCH_MULTIPLICITY_BUCKETS = ("one", "two", "three_or_more")
PARENT_STATES = ("parent_not_object", "parent_missing", "parent_null", "parent_malformed_type", "missing", "null", "empty_object", "nonempty_object", "malformed_type")
ARRAY_STATES = ("missing", "null", "empty_array", "nonempty_array", "malformed_type")


class RawEffectObjectSignatureError(ValueError):
    """Raised when pinned inputs or aggregate invariants fail."""


def _member_object_state(parent: Any, key: str) -> tuple[str, dict[str, Any] | None]:
    if not isinstance(parent, dict):
        return "parent_not_object", None
    if key not in parent:
        return "missing", None
    value = parent[key]
    if value is None:
        return "null", None
    if isinstance(value, dict):
        return ("empty_object" if not value else "nonempty_object"), value
    return "malformed_type", None


def _effect_array_state(unit: dict[str, Any]) -> tuple[str, list[Any] | None]:
    if "effects" not in unit:
        return "missing", None
    value = unit["effects"]
    if value is None:
        return "null", None
    if isinstance(value, list):
        return ("empty_array" if not value else "nonempty_array"), value
    return "malformed_type", None


def _source_field_state(effect: dict[str, Any], field: str) -> str:
    if field not in effect:
        return "absent"
    value = effect[field]
    if value is None:
        return "null"
    if isinstance(value, str):
        return "empty_string" if value.strip() == "" else "nonempty_string"
    if isinstance(value, bool):
        return "boolean_true" if value else "boolean_false"
    if isinstance(value, (int, float)):
        if isinstance(value, float) and not math.isfinite(value):
            return "non_finite_number"
        if value == 0:
            return "number_zero"
        return "number_positive" if value > 0 else "number_negative"
    if isinstance(value, list):
        return "empty_array" if not value else "nonempty_array"
    if isinstance(value, dict):
        return "empty_object" if not value else "nonempty_object"
    return "malformed_type"


def _validated_skill_book_sha256(skill_book_path: Path) -> str:
    try:
        skill_book = json.loads(skill_book_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RawEffectObjectSignatureError("Canonical skill book is unavailable or invalid") from error
    skills = skill_book.get("skills") if isinstance(skill_book, dict) else None
    if not isinstance(skills, dict) or any(
        label not in skills or not isinstance(skills[label], dict)
        for label in FOCUSED_EFFECT_LABEL_TOKENS.values()
    ):
        raise RawEffectObjectSignatureError(
            "Focused effect-label names do not resolve in the canonical skill book"
        )
    return sha256_file(skill_book_path)


def _unmodeled_count_bucket(effect: dict[str, Any]) -> str:
    count = sum(1 for key in effect if key not in EFFECT_SOURCE_FIELDS)
    if count == 0:
        return "zero"
    if count == 1:
        return "one"
    if count <= 4:
        return "two_to_four"
    return "five_plus"


_SIGNATURE_FIELDS = ("side", *EFFECT_SOURCE_FIELDS, "unmodeled_member_count_bucket")


def summarize_effect_member_signatures(
    records: Iterable[dict[str, Any]], *, expected_rows: int, max_signatures: int = MAX_SIGNATURES
) -> dict[str, Any]:
    """Count same-object effect member states without emitting source values."""
    if not isinstance(expected_rows, int) or isinstance(expected_rows, bool) or expected_rows < 0:
        raise RawEffectObjectSignatureError("Expected raw row count must be a nonnegative integer")
    if not isinstance(max_signatures, int) or isinstance(max_signatures, bool) or max_signatures < 1:
        raise RawEffectObjectSignatureError("Maximum signature count must be a positive integer")

    rows_seen = 0
    team_states = {side: Counter() for side in SIDES}
    map_states = {side: Counter() for side in SIDES}
    array_states = {side: Counter() for side in SIDES}
    roster_unit_objects = Counter()
    non_object_roster_values = Counter()
    effect_object_occurrences = Counter()
    non_object_effect_items = Counter()
    snapshots_with_effect_objects = Counter()
    signature_occurrences: Counter[tuple[str, ...]] = Counter()
    signature_snapshot_rows: Counter[tuple[str, ...]] = Counter()
    focused_label_evidence = {
        alias: {
            "effect_object_occurrences_by_side": Counter(),
            "roster_unit_objects_with_match_by_side": Counter(),
            "snapshot_rows_with_match_by_side": Counter(),
            "roster_unit_match_multiplicity_by_side": {
                side: Counter() for side in SIDES
            },
            "matched_object_turns_source_state_counts_by_side": {
                side: Counter() for side in SIDES
            },
        }
        for alias in FOCUSED_EFFECT_LABEL_TOKENS
    }

    for record in records:
        if not isinstance(record, dict):
            raise RawEffectObjectSignatureError("Decoded raw source row is not an object")
        rows_seen += 1
        _d_state, d = _member_object_state(record, "d")
        _state_state, state = _member_object_state(d, "state") if d is not None else ("parent_not_object", None)
        teams_state, teams = _member_object_state(state, "teams") if state is not None else ("parent_not_object", None)

        for side in SIDES:
            if teams is not None:
                team_state, team = _member_object_state(teams, side)
            elif teams_state in ("missing", "null", "malformed_type"):
                team_state, team = "parent_" + teams_state, None
            else:
                team_state, team = "parent_not_object", None
            team_states[side][team_state] += 1
            map_state, players = _member_object_state(team, "players_by_num") if team is not None else ("parent_not_object", None)
            map_states[side][map_state] += 1
            if players is None:
                continue

            row_signatures: set[tuple[str, ...]] = set()
            row_focused_label_matches: set[str] = set()
            for unit in players.values():
                if not isinstance(unit, dict):
                    non_object_roster_values[side] += 1
                    continue
                roster_unit_objects[side] += 1
                array_state, effects = _effect_array_state(unit)
                array_states[side][array_state] += 1
                if not isinstance(effects, list) or not effects:
                    continue

                unit_focused_label_matches: Counter[str] = Counter()
                for effect in effects:
                    if not isinstance(effect, dict):
                        non_object_effect_items[side] += 1
                        continue
                    signature = (side, *(_source_field_state(effect, field) for field in EFFECT_SOURCE_FIELDS),
                                 _unmodeled_count_bucket(effect))
                    signature_occurrences[signature] += 1
                    effect_object_occurrences[side] += 1
                    row_signatures.add(signature)
                    label = effect.get("label")
                    if isinstance(label, str):
                        for alias, exact_label in FOCUSED_EFFECT_LABEL_TOKENS.items():
                            if label == exact_label:
                                evidence = focused_label_evidence[alias]
                                evidence["effect_object_occurrences_by_side"][side] += 1
                                evidence["matched_object_turns_source_state_counts_by_side"][side][
                                    _source_field_state(effect, "turns")
                                ] += 1
                                unit_focused_label_matches[alias] += 1
                    if len(signature_occurrences) > max_signatures:
                        raise RawEffectObjectSignatureError("Distinct effect-object signature count exceeds the pinned safety limit")

                for alias, match_count in unit_focused_label_matches.items():
                    evidence = focused_label_evidence[alias]
                    evidence["roster_unit_objects_with_match_by_side"][side] += 1
                    row_focused_label_matches.add(alias)
                    multiplicity = (
                        "one" if match_count == 1
                        else "two" if match_count == 2
                        else "three_or_more"
                    )
                    evidence["roster_unit_match_multiplicity_by_side"][side][multiplicity] += 1

            for alias in row_focused_label_matches:
                focused_label_evidence[alias]["snapshot_rows_with_match_by_side"][side] += 1

            if row_signatures:
                snapshots_with_effect_objects[side] += 1
                for signature in row_signatures:
                    signature_snapshot_rows[signature] += 1

    if rows_seen != expected_rows:
        raise RawEffectObjectSignatureError("Scanned raw row count differs from the pinned denominator")
    for side in SIDES:
        if sum(team_states[side].values()) != expected_rows:
            raise RawEffectObjectSignatureError("Team-parent states do not reconcile to raw snapshots")
        if sum(map_states[side].values()) != expected_rows:
            raise RawEffectObjectSignatureError("Roster-map states do not reconcile to raw snapshots")
        if sum(array_states[side].values()) != roster_unit_objects[side]:
            raise RawEffectObjectSignatureError("Effect-array states do not reconcile to roster-unit objects")
        if sum(signature_occurrences[key] for key in signature_occurrences if key[0] == side) != effect_object_occurrences[side]:
            raise RawEffectObjectSignatureError("Effect-object signature counts do not reconcile by side")
    if any(value > expected_rows for value in signature_snapshot_rows.values()):
        raise RawEffectObjectSignatureError("A signature occurs in more snapshot rows than the raw denominator")

    focused_label_report = {}
    for alias, evidence in focused_label_evidence.items():
        by_side = {}
        for side in SIDES:
            object_count = int(evidence["effect_object_occurrences_by_side"][side])
            unit_count = int(evidence["roster_unit_objects_with_match_by_side"][side])
            snapshot_count = int(evidence["snapshot_rows_with_match_by_side"][side])
            turns_counts = evidence["matched_object_turns_source_state_counts_by_side"][side]
            multiplicity_counts = evidence["roster_unit_match_multiplicity_by_side"][side]
            if sum(turns_counts.values()) != object_count:
                raise RawEffectObjectSignatureError(
                    "Focused exact-label turn states do not reconcile for " + alias
                )
            if sum(multiplicity_counts.values()) != unit_count:
                raise RawEffectObjectSignatureError(
                    "Focused exact-label roster-unit multiplicity does not reconcile for " + alias
                )
            if snapshot_count > unit_count or unit_count > roster_unit_objects[side] or snapshot_count > expected_rows:
                raise RawEffectObjectSignatureError(
                    "Focused exact-label denominator exceeds its source population for " + alias
                )
            by_side[side] = {
                "effect_object_occurrences": object_count,
                "roster_unit_objects_with_match": unit_count,
                "snapshot_rows_with_match": snapshot_count,
                "roster_unit_match_multiplicity": {
                    bucket: int(multiplicity_counts[bucket])
                    for bucket in MATCH_MULTIPLICITY_BUCKETS
                },
                "matched_object_turns_source_state_counts": {
                    state: int(count) for state, count in sorted(turns_counts.items())
                },
            }
        focused_label_report[alias] = by_side

    signatures = []
    for key in sorted(signature_occurrences):
        item = dict(zip(_SIGNATURE_FIELDS, key))
        item["effect_object_occurrences"] = int(signature_occurrences[key])
        item["snapshot_rows"] = int(signature_snapshot_rows[key])
        signatures.append(item)

    return {
        "schema": SCHEMA,
        "raw_snapshot_rows": rows_seen,
        "sides": {
            side: {
                "team_parent_shape_counts": {state: int(team_states[side][state]) for state in PARENT_STATES},
                "players_by_num_shape_counts": {state: int(map_states[side][state]) for state in PARENT_STATES},
                "roster_unit_object_denominator": int(roster_unit_objects[side]),
                "non_object_roster_slot_values": int(non_object_roster_values[side]),
                "effect_array_shape_counts": {state: int(array_states[side][state]) for state in ARRAY_STATES},
                "effect_object_occurrences": int(effect_object_occurrences[side]),
                "non_object_effect_item_occurrences": int(non_object_effect_items[side]),
                "snapshots_with_effect_objects": int(snapshots_with_effect_objects[side]),
            } for side in SIDES
        },
        "distinct_same_object_signatures": len(signatures),
        "signatures": signatures,
        "focused_exact_label_evidence": {
            "filter_field": "effect.label",
            "match_mode": "exact_string_equality",
            "by_skill_alias": focused_label_report,
        },
        "scope": {
            "side_allowlist": list(SIDES),
            "member_fields": list(EFFECT_SOURCE_FIELDS),
            "unmodeled_member_names_or_values_emitted": False,
            "effect_keys_labels_values_or_turns_emitted": False,
            "roster_slot_keys_or_unit_identifiers_emitted": False,
            "same_effect_object_cooccurrence_only": True,
            "snapshot_and_effect_object_denominators_separate": True,
            "focused_effect_label_filter_uses_canonical_skill_book_names": True,
            "focused_effect_label_matches_are_exact_string_only": True,
            "focused_effect_label_values_emitted": False,
            "focused_effect_label_match_establishes_effect_identity": False,
        },
        "limitations": [
            "Signatures describe fixed member-state co-occurrence within one raw effect object only; they do not identify an effect or a unit.",
            "Ally/enemy are roster-side containers, not applier/recipient, viewer-relative, or turn-owner identities.",
            "No effect key, kind, label, value, duration, application, expiry, stacking, lifecycle, or clock semantics are inferred.",
            "An exact canonical skill-name match in effect.label is text co-occurrence only; it does not establish that the roster effect is that skill mechanic.",
            "Multiple exact-label objects under one roster unit in one snapshot do not establish stacking, multiple appliers, recipient identity, or protection-link multiplicity.",
            "The redacted extra-member count is not evidence that an unmodeled member is named value or any other field.",
            "Historical raw observations are not a current-client contract, native Engine status layer, action legality result, or mechanics qualification.",
        ],
    }


def build_report(artifact_dir: Path) -> dict[str, Any]:
    source_dir = Path(artifact_dir)
    manifest, manifest_sha256 = _read_pinned_manifest(source_dir)
    parquet_meta = manifest.get("parquet", {})
    family_totals = manifest.get("totals", {}).get("family_counts", {})
    info = parquet_meta.get("raw") if isinstance(parquet_meta, dict) else None
    if not isinstance(info, dict) or not isinstance(family_totals, dict):
        raise RawEffectObjectSignatureError("Pinned manifest is missing the raw family descriptor")
    expected_rows = EXPECTED_FAMILY_ROWS["raw"]
    if family_totals.get("raw") != expected_rows or info.get("rows") != expected_rows:
        raise RawEffectObjectSignatureError("Raw family row count differs from the pinned denominator")
    path_name = info.get("path")
    if not isinstance(path_name, str) or Path(path_name).name != path_name:
        raise RawEffectObjectSignatureError("Raw Parquet path is unsafe")
    parquet_path = source_dir / path_name
    if not parquet_path.is_file():
        raise RawEffectObjectSignatureError("Pinned raw Parquet file is missing")
    actual_bytes = parquet_path.stat().st_size
    actual_sha256 = sha256_file(parquet_path)
    if actual_bytes != info.get("bytes") or actual_sha256 != info.get("sha256"):
        raise RawEffectObjectSignatureError("Raw Parquet size/SHA-256 differs from pinned manifest")
    skill_book_path = Path(__file__).resolve().parents[2] / "data" / "skill_book.json"
    skill_book_sha256 = _validated_skill_book_sha256(skill_book_path)

    result = summarize_effect_member_signatures(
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
        "skill_book_sha256": skill_book_sha256,
        "analysis_code_sha256": sha256_file(Path(__file__)),
    }
    return result


def render_markdown(report: dict[str, Any]) -> str:
    source = report["source"]
    lines = [
        "# Pinned raw roster effect-object same-row signature census", "",
        "Aggregate-only member-state co-occurrence. No effect keys, labels, values, identifiers or source strings are emitted.", "",
        f"- Source run: {source['workflow_run_id']}",
        f"- Source archive SHA-256: {source['source_archive_sha256']}",
        f"- Parser manifest SHA-256: {source['parser_manifest_sha256']}",
        f"- Raw Parquet SHA-256: {source['raw_file_sha256']}",
        f"- Skill book SHA-256: {source['skill_book_sha256']}", "",
        "## Denominators by roster side", "",
        "| Side | Raw snapshots | Roster unit objects | Effect objects | Snapshots with effect objects | Non-object effect items |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for side in SIDES:
        item = report["sides"][side]
        lines.append(f"| {side} | {report['raw_snapshot_rows']:,} | {item['roster_unit_object_denominator']:,} | {item['effect_object_occurrences']:,} | {item['snapshots_with_effect_objects']:,} | {item['non_object_effect_item_occurrences']:,} |")
    lines += [
        "", "## Effect-object signatures", "",
        "| Side | key state | kind state | label state | turns state | value state | Unmodeled member-count bucket | Effect-object occurrences | Snapshot rows |",
        "|---|---|---|---|---|---|---|---:|---:|",
    ]
    for item in report["signatures"]:
        lines.append(f"| {item['side']} | {item['key']} | {item['kind']} | {item['label']} | {item['turns']} | {item['value']} | {item['unmodeled_member_count_bucket']} | {item['effect_object_occurrences']:,} | {item['snapshot_rows']:,} |")
    lines += [
        "",
        "## Exact canonical skill-label matches",
        "",
        "A fixed skill alias is counted only when an effect object's label is an exact string match to a name present in the pinned canonical skill book. The report never emits the matching label, key, kind, value or roster identifier; counts are co-occurrence only.",
        "",
        "| Skill alias | Side | Matching effect objects | Roster unit objects with match | Snapshot rows with match | Units with 1 match | Units with 2 matches | Units with 3+ matches |",
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for alias, sides in report["focused_exact_label_evidence"]["by_skill_alias"].items():
        for side in SIDES:
            item = sides[side]
            multiplicity = item["roster_unit_match_multiplicity"]
            lines.append(
                f"| {alias} | {side} | {item['effect_object_occurrences']:,} | "
                f"{item['roster_unit_objects_with_match']:,} | "
                f"{item['snapshot_rows_with_match']:,} | "
                f"{multiplicity['one']:,} | {multiplicity['two']:,} | "
                f"{multiplicity['three_or_more']:,} |"
            )
    lines += ["", "## Shape denominators", ""]
    for side in SIDES:
        item = report["sides"][side]
        lines += [f"### {side}", "", "| Effect-array state across roster-unit objects | Count |", "|---|---:|"]
        for state, count in item["effect_array_shape_counts"].items():
            lines.append(f"| {state} | {count:,} |")
        lines += ["", "| Roster-map shape per raw snapshot | Count |", "|---|---:|"]
        for state, count in item["players_by_num_shape_counts"].items():
            lines.append(f"| {state} | {count:,} |")
        lines.append("")
    lines += ["## Interpretation limits", ""]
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
    except (OSError, RawMiscSchemaError, RawEffectObjectSignatureError, KeyError, TypeError, ValueError) as error:
        print(f"RAW_EFFECT_OBJECT_SIGNATURE_CENSUS_FAILED: {error}", file=sys.stderr)
        return 2
    args.output_json.parent.mkdir(parents=True, exist_ok=True)
    args.markdown.parent.mkdir(parents=True, exist_ok=True)
    args.output_json.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    args.markdown.write_text(render_markdown(report), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
