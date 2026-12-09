from __future__ import annotations
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))
import summarize_turns_raw_match_group_coverage as coverage
import summarize_turns_same_row_control as turns_module
import summarize_raw_misc_schema as raw_module


def turn(match_id="private-match-A"):
    return {"d": {"matchId": match_id, "turnNo": 7, "myTurn": True}}


def raw(match_id="private-match-A", spectator=False, in_match=True):
    return {"d": {"matchId": match_id, "viewer": {"is_spectator": spectator},
                  "me": {"in_match": in_match}}}


class TurnsRawMatchGroupCoverageTests(unittest.TestCase):
    def test_exact_typed_group_overlap_and_context_sets_reconcile(self):
        turns = [
            turn("private-match-A"), turn("private-match-A"), turn("private-match-B"),
            turn(7), turn("7"), turn(None), {"d": {}}, turn(True),
        ]
        raw_rows = [
            raw("private-match-A", False, True), raw("private-match-A", True, False),
            raw("private-match-B", True, False), raw(7, False, False),
            raw("private-match-C", False, True), raw("7", "true", False),
            {"d": {"matchId": ""}},
            {"d": {"matchId": "private-null", "viewer": {"is_spectator": None},
                   "me": {"in_match": None}}},
        ]
        report = coverage.summarize_match_group_coverage(
            turns, raw_rows, expected_turn_rows=8, expected_raw_rows=8
        )
        families, groups = report["families"], report["match_group_coverage"]
        self.assertEqual(families["turns"]["rows_with_valid_match_id"], 5)
        self.assertEqual(families["turns"]["match_id_state_counts"]["nonempty_string"], 4)
        self.assertEqual(families["turns"]["match_id_state_counts"]["number_positive"], 1)
        self.assertEqual(families["turns"]["match_id_state_counts"]["null"], 1)
        self.assertEqual(families["turns"]["match_id_state_counts"]["missing"], 1)
        self.assertEqual(families["turns"]["match_id_state_counts"]["malformed_type"], 1)
        self.assertEqual(families["raw"]["rows_with_valid_match_id"], 7)
        self.assertEqual(families["raw"]["match_id_state_counts"]["nonempty_string"], 6)
        self.assertEqual(families["raw"]["match_id_state_counts"]["empty_string"], 1)
        self.assertEqual(families["raw"]["row_context_counts"], {
            "player_context": 2, "spectator_context": 2, "unclassified_context": 4,
        })
        self.assertEqual(
            families["raw"]["row_context_flag_tuple_counts"],
            [
                {"viewer_is_spectator_state": "boolean_false", "me_in_match_state": "boolean_false", "rows": 1},
                {"viewer_is_spectator_state": "boolean_false", "me_in_match_state": "boolean_true", "rows": 2},
                {"viewer_is_spectator_state": "boolean_true", "me_in_match_state": "boolean_false", "rows": 2},
                {"viewer_is_spectator_state": "malformed_type", "me_in_match_state": "boolean_false", "rows": 1},
                {"viewer_is_spectator_state": "missing", "me_in_match_state": "missing", "rows": 1},
                {"viewer_is_spectator_state": "null", "me_in_match_state": "null", "rows": 1},
            ],
        )
        self.assertEqual(groups["distinct_turns_match_groups"], 4)
        self.assertEqual(groups["distinct_raw_match_groups"], 6)
        self.assertEqual(groups["distinct_match_groups_in_both_families"], 3)
        self.assertEqual(groups["distinct_turns_match_groups_without_raw"], 1)
        self.assertEqual(groups["distinct_raw_match_groups_without_turns"], 3)
        self.assertEqual(groups["overlap_raw_group_context_counts"], {
            "player_only": 0, "spectator_only": 1, "both_player_and_spectator": 1,
            "player_and_unclassified": 0, "spectator_and_unclassified": 0,
            "all_three_contexts": 0, "unclassified_only": 1,
        })
        self.assertEqual(groups["turns_rows_in_overlap_match_groups"], 4)
        self.assertEqual(groups["turns_rows_in_turn_only_match_groups"], 1)
        self.assertEqual(groups["turns_rows_in_overlap_by_raw_group_context"], {
            "player_only": 0, "spectator_only": 1, "both_player_and_spectator": 2,
            "player_and_unclassified": 0, "spectator_and_unclassified": 0,
            "all_three_contexts": 0, "unclassified_only": 1,
        })
        self.assertEqual(groups["raw_snapshot_rows_in_overlap_match_groups"], 4)
        self.assertEqual(groups["raw_snapshot_rows_in_raw_only_match_groups"], 3)
        self.assertEqual(groups["raw_snapshot_rows_in_overlap_by_row_context"], {
            "player_context": 1, "spectator_context": 2, "unclassified_context": 1,
        })
        self.assertEqual(groups["raw_snapshot_rows_in_raw_only_by_row_context"], {
            "player_context": 1, "spectator_context": 0, "unclassified_context": 2,
        })
        self.assertEqual(sum(groups["overlap_raw_group_context_counts"].values()), 3)
        self.assertEqual(sum(groups["turns_rows_in_overlap_by_raw_group_context"].values()), 4)
        self.assertEqual(sum(groups["raw_snapshot_rows_in_overlap_by_row_context"].values()), 4)

    def test_nonstandard_json_number_sentinels_are_malformed_numbers(self):
        report = coverage.summarize_match_group_coverage(
            [turn(turns_module.MALFORMED_CONSTANT), turn(float("nan"))],
            [raw(raw_module._MALFORMED_JSON_VALUE), raw(float("inf"))],
            expected_turn_rows=2,
            expected_raw_rows=2,
        )
        self.assertEqual(report["families"]["turns"]["match_id_state_counts"]["malformed_number"], 2)
        self.assertEqual(report["families"]["raw"]["match_id_state_counts"]["malformed_number"], 2)
        self.assertEqual(report["match_group_coverage"]["distinct_match_groups_in_both_families"], 0)

    def test_types_are_not_coerced_and_whitespace_key_is_empty(self):
        report = coverage.summarize_match_group_coverage(
            [turn(7), turn("007"), turn("7"), turn("  ")],
            [raw("7"), raw("007"), raw(7), raw("  ")],
            expected_turn_rows=4, expected_raw_rows=4,
        )
        groups = report["match_group_coverage"]
        self.assertEqual(groups["distinct_turns_match_groups"], 3)
        self.assertEqual(groups["distinct_raw_match_groups"], 3)
        self.assertEqual(groups["distinct_match_groups_in_both_families"], 3)
        self.assertEqual(groups["turns_rows_in_overlap_match_groups"], 3)
        self.assertEqual(report["families"]["turns"]["match_id_state_counts"]["empty_string"], 1)

    def test_identifiers_and_values_never_appear_in_aggregate(self):
        private = "private-match-secret-84721"
        report = coverage.summarize_match_group_coverage(
            [turn(private)], [raw(private)], expected_turn_rows=1, expected_raw_rows=1,
        )
        encoded = json.dumps(report, sort_keys=True)
        self.assertNotIn(private, encoded)
        self.assertNotIn("turnNo", encoded)
        self.assertNotIn("timestamp", encoded)
        self.assertNotIn("row_sequence", encoded)
        self.assertFalse(report["scope"]["match_id_values_or_hashes_emitted"])
        self.assertFalse(report["scope"]["turn_rows_joined_to_raw_snapshot_rows"])

    def test_conflicting_missing_null_and_malformed_viewer_flags_stay_unclassified(self):
        rows = [
            raw("match-a", True, True), raw("match-b", False, False),
            raw("match-c", None, True),
            {"d": {"matchId": "match-d", "me": {"in_match": False}}},
            {"d": {"matchId": "match-e", "viewer": {"is_spectator": "false"},
                   "me": {"in_match": True}}},
        ]
        report = coverage.summarize_match_group_coverage(
            [turn(f"match-{letter}") for letter in "abcde"],
            rows, expected_turn_rows=5, expected_raw_rows=5,
        )
        self.assertEqual(report["families"]["raw"]["row_context_counts"], {
            "player_context": 0, "spectator_context": 0, "unclassified_context": 5,
        })
        self.assertEqual(
            report["match_group_coverage"]["overlap_raw_group_context_counts"]["unclassified_only"], 5
        )

    def test_bad_records_and_denominator_mismatches_fail_closed(self):
        with self.assertRaisesRegex(coverage.MatchGroupCoverageError, "turns row"):
            coverage.summarize_match_group_coverage([{}], [], expected_turn_rows=1, expected_raw_rows=0)
        with self.assertRaisesRegex(coverage.MatchGroupCoverageError, "raw row"):
            coverage.summarize_match_group_coverage([turn()], [{}], expected_turn_rows=1, expected_raw_rows=1)
        with self.assertRaisesRegex(coverage.MatchGroupCoverageError, "turns row count"):
            coverage.summarize_match_group_coverage([turn()], [], expected_turn_rows=2, expected_raw_rows=0)
        with self.assertRaisesRegex(coverage.MatchGroupCoverageError, "raw row count"):
            coverage.summarize_match_group_coverage([turn()], [raw()], expected_turn_rows=1, expected_raw_rows=2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
