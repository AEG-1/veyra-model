from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/historical_pvp_corpus/summarize_healing_revive_crosswalk.py"
spec = importlib.util.spec_from_file_location("healing_revive_crosswalk", SCRIPT)
assert spec and spec.loader
crosswalk = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = crosswalk
spec.loader.exec_module(crosswalk)


def context(rows, *, perspective="unknown", presence=None, states=None, absent=None):
    presence = dict(presence or {})
    states = dict(states or {})
    absent = dict(absent or {})
    return {
        "rows": rows,
        "perspective": perspective,
        "field_path_row_presence": presence,
        "field_path_absent_rows": absent,
        "field_path_value_states": states,
    }


def make_manifest():
    log_presence = {}
    log_absent = {}
    log_occurrences = {}
    log_states = {}
    raw_presence = {}
    raw_occurrences = {}
    player_presence = {}
    spectator_presence = {}
    for leaf, (log_rows, player_rows, spectator_rows, nested, states) in crosswalk.PATHS.items():
        log_path = "d.details.formula." + leaf
        raw_path = "d.state.new_logs[].details.formula." + leaf
        log_presence[log_path] = log_rows
        log_absent[log_path] = crosswalk.FAMILY_ROWS["logs"] - log_rows
        log_occurrences[log_path] = log_rows
        log_states[log_path] = dict(states)
        player_presence[raw_path] = player_rows
        spectator_presence[raw_path] = spectator_rows
        raw_presence[raw_path] = player_rows + spectator_rows
        raw_occurrences[raw_path] = nested

    logs = {
        "rows": crosswalk.FAMILY_ROWS["logs"],
        "field_path_row_presence": log_presence,
        "field_path_absent_rows": log_absent,
        "field_path_occurrences": log_occurrences,
        "field_path_coverage_by_context": [context(
            crosswalk.FAMILY_ROWS["logs"],
            presence=log_presence,
            states=log_states,
            absent=log_absent,
        )],
    }
    player = context(crosswalk.RAW_PLAYER_ROWS, perspective="player", presence=player_presence)
    spectator = context(crosswalk.RAW_SPECTATOR_ROWS, perspective="spectator", presence=spectator_presence)
    raw = {
        "rows": crosswalk.FAMILY_ROWS["raw"],
        "field_path_row_presence": raw_presence,
        "field_path_occurrences": raw_occurrences,
        "field_path_coverage_by_context": [player, spectator],
    }
    return {
        "schema": "veyra.historical_pvp_corpus_manifest.v1",
        "archive": {
            "sha256": crosswalk.SOURCE_SHA,
            "compressed_bytes": crosswalk.ARCHIVE_BYTES,
            "declared_uncompressed_bytes": crosswalk.EXPANDED_BYTES,
            "actual_uncompressed_bytes_read": crosswalk.EXPANDED_BYTES,
            "crc_verified": True,
            "crc_verified_member_count": 20,
            "member_count": 20,
            "ndjson_shard_count": 20,
        },
        "parser": {"version": "1.0.3"},
        "coverage_report": {"sha256": crosswalk.REPORT_SHA},
        "totals": {
            "family_counts": dict(crosswalk.FAMILY_ROWS),
            "valid_rows": sum(crosswalk.FAMILY_ROWS.values()),
            "malformed_rows": 0,
            "blank_lines": 0,
        },
        "families": {"logs": logs, "raw": raw},
    }


class HealingReviveCrosswalkTests(unittest.TestCase):
    def test_thirteen_paths_retain_separate_log_raw_and_nested_denominators(self):
        result = crosswalk.build(make_manifest(), "a" * 64)
        self.assertEqual(result["denominators"], {
            "logs": 7_016_751,
            "rawSnapshots": 42_296,
            "rawPlayerSnapshots": 56,
            "rawSpectatorSnapshots": 42_240,
            "paths": 13,
        })
        self.assertEqual(len(result["paths"]), 13)
        for row in result["paths"]:
            self.assertEqual(
                row["rawSnapshotParentRowsPresent"],
                row["rawPlayerSnapshotRowsPresent"] + row["rawSpectatorSnapshotRowsPresent"],
            )
            self.assertNotEqual(
                row["rawSnapshotParentRowsPresent"],
                row["rawNestedFormulaOccurrences"],
            )

    def test_zero_only_passive_and_applied_heal_fields_remain_distinct(self):
        result = crosswalk.build(make_manifest(), "b" * 64)
        rows = {row["leaf"]: row for row in result["paths"]}
        self.assertEqual(rows["actor_cleric_passive_heal"]["logValueStates"],
                         {"number:number_zero": 932_573})
        self.assertEqual(rows["actual_healed"]["logValueStates"], {
            "number:number_nonzero": 79_847, "number:number_zero": 97
        })
        self.assertEqual(rows["healed"]["logValueStates"], {
            "number:number_nonzero": 30_743, "number:number_zero": 113
        })
        self.assertNotEqual(
            rows["actual_healed"]["logRowsPresent"],
            rows["healed"]["logRowsPresent"],
            "actual_healed and healed are separate observed paths, not interchangeable outputs",
        )

    def test_revive_hp_and_rate_keep_distinct_observation_counts(self):
        result = crosswalk.build(make_manifest(), "c" * 64)
        rows = {row["leaf"]: row for row in result["paths"]}
        self.assertEqual(rows["revive_hp"]["logRowsPresent"], 4_350)
        self.assertEqual(rows["revive_hp"]["rawNestedFormulaOccurrences"], 74)
        self.assertEqual(rows["revive_rate"]["logRowsPresent"], 869)
        self.assertEqual(rows["revive_rate"]["rawNestedFormulaOccurrences"], 41)
        self.assertFalse(result["claims"]["historicalReviveFormulaParityProven"])

    def test_bad_raw_perspective_counts_fail_closed(self):
        manifest = make_manifest()
        manifest["families"]["raw"]["field_path_coverage_by_context"][0]["rows"] = 55
        with self.assertRaisesRegex(ValueError, "raw player/spectator denominators changed"):
            crosswalk.build(manifest, "d" * 64)

    def test_bad_heal_value_state_fails_closed(self):
        manifest = make_manifest()
        leaf = "actual_healed"
        path = "d.details.formula." + leaf
        manifest["families"]["logs"]["field_path_coverage_by_context"][0]["field_path_value_states"][path] = {
            "number:number_zero": 79_944
        }
        with self.assertRaisesRegex(ValueError, "pinned standalone-log value states changed"):
            crosswalk.build(manifest, "e" * 64)

    def test_source_archive_pin_is_mandatory(self):
        manifest = make_manifest()
        manifest["archive"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "source archive identity mismatch"):
            crosswalk.build(manifest, "f" * 64)


if __name__ == "__main__":
    unittest.main()
