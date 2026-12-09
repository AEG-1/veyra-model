from __future__ import annotations

import hashlib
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
    return {
        "d": {
            "matchId": match_id,
            "viewer": {"is_spectator": spectator},
            "me": {"in_match": in_match},
        }
    }


def raw_without_match_id():
    return {
        "d": {
            "viewer": {"is_spectator": False},
            "me": {"in_match": True},
        }
    }


class TurnsRawMatchGroupCoverageTests(unittest.TestCase):
    def test_exact_typed_group_overlap_and_context_rows_reconcile(self):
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
        self.assertEqual(groups["distinct_match_groups_in_both_families"], 4)
        self.assertEqual(groups["distinct_turns_match_groups_without_raw"], 0)
        self.assertEqual(groups["distinct_raw_match_groups_without_turns"], 2)
        self.assertEqual(groups["overlap_raw_group_context_counts"], {
            "player_only": 0, "spectator_only": 1, "both_player_and_spectator": 1,
            "player_and_unclassified": 0, "spectator_and_unclassified": 0,
            "all_three_contexts": 0, "unclassified_only": 2,
        })
        self.assertEqual(groups["turns_rows_in_overlap_match_groups"], 5)
        self.assertEqual(groups["turns_rows_in_turn_only_match_groups"], 0)
        self.assertEqual(groups["turns_rows_in_overlap_by_raw_group_context"], {
            "player_only": 0, "spectator_only": 1, "both_player_and_spectator": 2,
            "player_and_unclassified": 0, "spectator_and_unclassified": 0,
            "all_three_contexts": 0, "unclassified_only": 2,
        })
        self.assertEqual(groups["raw_snapshot_rows_in_overlap_match_groups"], 5)
        self.assertEqual(groups["raw_snapshot_rows_in_raw_only_match_groups"], 2)
        self.assertEqual(groups["raw_snapshot_rows_in_overlap_by_row_context"], {
            "player_context": 1, "spectator_context": 2, "unclassified_context": 2,
        })
        self.assertEqual(groups["raw_snapshot_rows_in_raw_only_by_row_context"], {
            "player_context": 1, "spectator_context": 0, "unclassified_context": 1,
        })

    def test_all_seven_raw_group_context_categories_and_duplicate_raw_row(self):
        keys = [
            "context-player-only",
            "context-spectator-only",
            "context-both",
            "context-player-unclassified",
            "context-spectator-unclassified",
            "context-all-three",
            "context-unclassified-only",
        ]
        turns = [turn(key) for key in keys]
        duplicate_player_row = raw(keys[0], spectator=False, in_match=True)
        raw_rows = [
            duplicate_player_row,
            dict(duplicate_player_row),  # exact duplicate row: row count changes, group count does not
            raw(keys[1], spectator=True, in_match=False),
            raw(keys[2], spectator=False, in_match=True),
            raw(keys[2], spectator=True, in_match=False),
            raw(keys[3], spectator=False, in_match=True),
            raw(keys[3], spectator=True, in_match=True),  # contradictory pair -> unclassified
            raw(keys[4], spectator=True, in_match=False),
            raw(keys[4], spectator=False, in_match=False),  # contradictory pair -> unclassified
            raw(keys[5], spectator=False, in_match=True),
            raw(keys[5], spectator=True, in_match=False),
            raw(keys[5], spectator=True, in_match=True),  # all three context classes in one group
            raw(keys[6], spectator=True, in_match=True),
        ]
        report = coverage.summarize_match_group_coverage(
            turns, raw_rows, expected_turn_rows=7, expected_raw_rows=13
        )
        groups = report["match_group_coverage"]
        expected_categories = {
            "player_only": 1,
            "spectator_only": 1,
            "both_player_and_spectator": 1,
            "player_and_unclassified": 1,
            "spectator_and_unclassified": 1,
            "all_three_contexts": 1,
            "unclassified_only": 1,
        }
        self.assertEqual(groups["overlap_raw_group_context_counts"], expected_categories)
        self.assertEqual(groups["distinct_turns_match_groups"], 7)
        self.assertEqual(groups["distinct_raw_match_groups"], 7)
        self.assertEqual(groups["distinct_match_groups_in_both_families"], 7)
        self.assertEqual(groups["distinct_raw_match_groups_without_turns"], 0)
        self.assertEqual(groups["turns_rows_in_overlap_match_groups"], 7)
        self.assertEqual(groups["turns_rows_in_overlap_by_raw_group_context"], expected_categories)
        self.assertEqual(groups["raw_snapshot_rows_in_overlap_match_groups"], 13)
        self.assertEqual(groups["raw_snapshot_rows_in_overlap_by_row_context"], {
            "player_context": 5,
            "spectator_context": 4,
            "unclassified_context": 4,
        })
        self.assertEqual(groups["raw_snapshot_rows_in_raw_only_match_groups"], 0)
        self.assertEqual(sum(expected_categories.values()), 7)
        self.assertEqual(sum(groups["raw_snapshot_rows_in_overlap_by_row_context"].values()), 13)

    def test_match_id_state_counts_reconcile_for_both_families(self):
        turn_records = [
            {"d": {}},
            turn(None),
            turn(""),
            turn("valid-string"),
            turn(0),
            turn(3),
            turn(-2),
            turn(turns_module.MALFORMED_CONSTANT),
            turn(float("nan")),
            turn({"bad": "unhashable-key"}),
            turn(["malformed", "key"]),
            turn(True),
        ]
        raw_records = [
            raw_without_match_id(),
            raw(None),
            raw(""),
            raw("valid-string"),
            raw(0),
            raw(3),
            raw(-2),
            raw(raw_module._MALFORMED_JSON_VALUE),
            raw(float("inf")),
            raw({"bad": "unhashable-key"}),
            raw(["malformed", "key"]),
            raw(True),
        ]
        report = coverage.summarize_match_group_coverage(
            turn_records, raw_records, expected_turn_rows=12, expected_raw_rows=12
        )
        expected_states = {
            "missing": 1,
            "null": 1,
            "empty_string": 1,
            "nonempty_string": 1,
            "number_zero": 1,
            "number_positive": 1,
            "number_negative": 1,
            "malformed_number": 2,
            "malformed_type": 3,
        }
        self.assertEqual(report["families"]["turns"]["match_id_state_counts"], expected_states)
        self.assertEqual(report["families"]["raw"]["match_id_state_counts"], expected_states)
        self.assertEqual(report["families"]["turns"]["rows_with_valid_match_id"], 4)
        self.assertEqual(report["families"]["raw"]["rows_with_valid_match_id"], 4)
        self.assertEqual(sum(expected_states.values()), 12)
        groups = report["match_group_coverage"]
        self.assertEqual(groups["distinct_turns_match_groups"], 4)
        self.assertEqual(groups["distinct_raw_match_groups"], 4)
        self.assertEqual(groups["distinct_match_groups_in_both_families"], 4)
        self.assertEqual(groups["turns_rows_in_overlap_match_groups"], 4)
        self.assertEqual(groups["raw_snapshot_rows_in_overlap_match_groups"], 4)
        self.assertEqual(groups["raw_snapshot_rows_in_overlap_by_row_context"], {
            "player_context": 4, "spectator_context": 0, "unclassified_context": 0,
        })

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

    def test_identifiers_participants_account_values_and_hashes_never_appear(self):
        private_match = "private-match-secret-84721"
        participant_name = "private-participant-display-name-945"
        account_name = "private-account-name-624"
        raw_value = "private-raw-field-value-732"
        timestamp_value = "private-captured-timestamp-value-508"
        match_id_digest = hashlib.sha256(private_match.encode("utf-8")).hexdigest()
        turn_record = turn(private_match)
        turn_record["d"]["participant_name"] = participant_name
        turn_record["d"]["timestamp"] = timestamp_value
        raw_record = raw(private_match)
        raw_record["d"]["participant_name"] = participant_name
        raw_record["d"]["account_name"] = account_name
        raw_record["d"]["source_value"] = raw_value
        raw_record["d"]["captured_at"] = timestamp_value
        report = coverage.summarize_match_group_coverage(
            [turn_record],
            [raw_record],
            expected_turn_rows=1,
            expected_raw_rows=1,
        )
        encoded = json.dumps(report, sort_keys=True)
        for private_value in (
            private_match, participant_name, account_name, raw_value,
            timestamp_value, match_id_digest
        ):
            self.assertNotIn(private_value, encoded)
        self.assertNotIn("turnNo", encoded)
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
