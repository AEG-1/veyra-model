from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))

from summarize_raw_roster_member_paths import (
    MEMBER_NAMES, REDACTED_MEMBER, RosterMemberCensusError, build_report,
)

SHAPES = {
    "advanced_class_name": ("string", "nonempty_string"),
    "advanced_class_slug": ("string", "nonempty_string"),
    "advanced_resource": ("number", "number_zero"),
    "advanced_resource_max": ("number", "number_positive"),
    "advanced_resource_name": ("string", "empty_string"),
    "alive": ("boolean", "boolean_true"),
    "damage_dealt": ("number", "number_positive"),
    "effect_badge": ("string", "empty_string"),
    "hp": ("number", "number_zero"),
    "hp_max": ("number", "number_positive"),
    "key": ("string", "nonempty_string"),
    "npc_id": ("number", "number_zero"),
    "role": ("string", "nonempty_string"),
    "shield": ("number", "number_zero"),
    "slot": ("number", "number_positive"),
    "tokens": ("number", "number_positive"),
    "username": ("string", "nonempty_string"),
    REDACTED_MEMBER: ("number", "number_positive"),
}


def entry(path, kind, shape, *, rows=2, present=2, occurrences=2):
    return {
        "path": path,
        "row_denominator": rows,
        "rows_present": present,
        "rows_absent": rows - present,
        "value_occurrences": occurrences,
        "value_type_counts": {kind: occurrences},
        "value_shape_counts": {shape: occurrences},
    }


def make_receipt(*, rows=2, roster_counts=None):
    roster_counts = roster_counts or {"ally": 3, "enemy": 2}
    paths = []
    for side in ("ally", "enemy"):
        base = f"d.state.teams.{side}.players_by_num"
        count = roster_counts[side]
        paths.append(entry(base, "object", "nonempty_object", rows=rows, occurrences=rows))
        paths.append(entry(base + ".{redacted_key}", "object", "nonempty_object", rows=rows, occurrences=count))
        for member, (kind, shape) in SHAPES.items():
            paths.append(entry(
                base + ".{redacted_key}." + member, kind, shape, rows=rows, occurrences=count
            ))
        paths.append(entry(base + ".{redacted_key}.effects", "array", "empty_array", rows=rows))
    return {
        "schema": "veyra.historical_pvp_raw_misc_schema_presence.v1",
        "source": {
            "workflow_run_id": 47816824681,
            "family_files": {"raw": {"rows": rows, "bytes": 1, "sha256": "fixture"}},
        },
        "scope": {
            "raw_values_emitted": False,
            "identifiers_or_names_emitted": False,
            "field_path_inventory_truncated": False,
            "unknown_or_dynamic_object_keys": "collapsed_to_{redacted_key}",
        },
        "families": {"raw": {
            "rows": rows, "field_paths_truncated": False, "field_paths": paths
        }},
    }


class RawRosterMemberPathTests(unittest.TestCase):
    def test_both_sides_keep_row_and_nested_occurrence_denominators_separate(self):
        report = build_report(make_receipt(), verify_pinned=False)
        self.assertEqual(report["summary"]["raw_snapshot_rows"], 2)
        self.assertEqual(report["summary"]["roster_object_occurrences_by_side"], {
            "ally": 3, "enemy": 2
        })
        self.assertEqual(report["summary"]["named_member_paths_per_side"], 17)
        self.assertEqual(report["summary"]["redacted_dynamic_member_paths_per_side"], 1)
        self.assertFalse(report["summary"]["token_max_path_observed"])
        self.assertEqual(len(report["sides"]["ally"]["members"]), 18)
        self.assertEqual(report["sides"]["enemy"]["members"]["slot"]["value_shape_counts"], {
            "number_positive": 2
        })

    def test_unclassified_roster_member_is_rejected_and_effects_are_excluded(self):
        payload = make_receipt()
        base = "d.state.teams.ally.players_by_num.{redacted_key}."
        payload["families"]["raw"]["field_paths"].append(
            entry(base + "private_name", "string", "nonempty_string", rows=2, occurrences=3)
        )
        with self.assertRaisesRegex(RosterMemberCensusError, "unclassified roster member path"):
            build_report(payload, verify_pinned=False)

        payload = make_receipt()
        report = build_report(payload, verify_pinned=False)
        self.assertNotIn("effects", report["sides"]["ally"]["members"])

    def test_unredacted_dynamic_name_is_rejected(self):
        payload = make_receipt()
        raw_paths = payload["families"]["raw"]["field_paths"]
        target = "d.state.teams.ally.players_by_num.{redacted_key}.{redacted_key}"
        raw_paths[:] = [p for p in raw_paths if p["path"] != target]
        raw_paths.append(entry(
            "d.state.teams.ally.players_by_num.{redacted_key}.{player_123}",
            "number", "number_positive", rows=2, occurrences=3,
        ))
        with self.assertRaises(RosterMemberCensusError):
            build_report(payload, verify_pinned=False)

    def test_wrong_row_or_occurrence_denominator_fails_closed(self):
        payload = make_receipt()
        target = "d.state.teams.enemy.players_by_num.{redacted_key}.hp"
        for path in payload["families"]["raw"]["field_paths"]:
            if path["path"] == target:
                path["rows_absent"] = 1
        with self.assertRaisesRegex(RosterMemberCensusError, "row-presence denominator"):
            build_report(payload, verify_pinned=False)

        payload = make_receipt()
        for path in payload["families"]["raw"]["field_paths"]:
            if path["path"] == target:
                path["value_shape_counts"] = {"number_zero": 1}
        with self.assertRaisesRegex(RosterMemberCensusError, "occurrence counts do not reconcile"):
            build_report(payload, verify_pinned=False)

    def test_raw_values_and_identifiers_are_not_allowed_by_input_scope(self):
        payload = make_receipt()
        payload["scope"]["raw_values_emitted"] = True
        with self.assertRaisesRegex(RosterMemberCensusError, "not explicitly aggregate-only"):
            build_report(payload, verify_pinned=False)


if __name__ == "__main__":
    unittest.main(verbosity=2)
