from __future__ import annotations

import json
import math
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))
import summarize_turn_chronology as chronology


MISSING = object()


def record(
    *,
    match_id="private-match-A",
    turn_no=1,
    seconds=10,
    omit_turn_no=False,
    omit_seconds=False,
    turn_key=MISSING,
    my_turn=MISSING,
):
    d = {"matchId": match_id, "turn": {}}
    if not omit_turn_no:
        d["turnNo"] = turn_no
    if not omit_seconds:
        d["turn"]["secondsLeft"] = seconds
    if turn_key is not MISSING:
        d["turn"]["key"] = turn_key
    if my_turn is not MISSING:
        d["myTurn"] = my_turn
    return {"d": d}


class TurnChronologyTests(unittest.TestCase):
    def test_categorizes_adjacent_turn_and_seconds_transitions_without_values(self):
        rows = [
            record(turn_no=3, seconds=9),
            record(turn_no=4, seconds=7),
            record(turn_no=4, seconds=5),
            record(turn_no=7, seconds=10),
            record(turn_no=6, seconds=0),
            record(match_id="private-match-B", turn_no=5, seconds=1),
            record(match_id="private-match-B", turn_no=5, seconds=1),
        ]
        summary = chronology.summarize_turn_chronology(rows, expected_rows=7)

        self.assertEqual(summary["rows"], 7)
        grouping = summary["grouping"]
        self.assertEqual(grouping["rows_with_valid_match_id"], 7)
        self.assertEqual(grouping["distinct_match_groups"], 2)
        self.assertEqual(grouping["rows_without_valid_match_id"], 0)

        adjacency = summary["source_row_order_adjacency"]
        self.assertEqual(adjacency["adjacent_same_match_row_pairs"], 5)
        self.assertEqual(adjacency["turn_no_transition_denominator"], 5)
        self.assertEqual(adjacency["turn_no_transition_counts"], {
            "same_finite_number": 2,
            "increase_by_one": 1,
            "increase_by_more_than_one": 1,
            "decrease_by_one": 1,
        })
        self.assertEqual(adjacency["seconds_left_transition_denominator"], 5)
        self.assertEqual(adjacency["seconds_left_transition_counts"], {
            "decrease": 3,
            "unchanged": 1,
            "increase": 1,
        })
        joint = {
            (cell["turn_no_transition"], cell["seconds_left_transition"]): cell["adjacent_row_pairs"]
            for cell in adjacency["joint_finite_turn_no_seconds_left_transition_counts"]
        }
        self.assertEqual(joint, {
            ("increase_by_one", "decrease"): 1,
            ("same_finite_number", "decrease"): 1,
            ("increase_by_more_than_one", "increase"): 1,
            ("decrease_by_one", "decrease"): 1,
            ("same_finite_number", "unchanged"): 1,
        })

        per_match = summary["per_match_aggregate_counts"]
        self.assertEqual(per_match["match_group_denominator"], 2)
        self.assertEqual(per_match["matches_with_multiple_distinct_turn_no_values"], 1)
        self.assertEqual(per_match["matches_with_repeated_turn_no_values"], 2)
        self.assertEqual(per_match["matches_with_any_turn_no_decrease_in_source_order"], 1)
        self.assertEqual(per_match["matches_with_any_turn_no_forward_gap_over_one_in_source_order"], 1)
        self.assertEqual(per_match["matches_with_any_equal_adjacent_turn_no_in_source_order"], 2)
        self.assertEqual(per_match["matches_with_all_adjacent_rows_having_finite_turn_no"], 2)
        self.assertEqual(per_match["matches_with_every_adjacent_turn_no_pair_increasing_by_one"], 0)
        self.assertEqual(per_match["matches_with_any_seconds_left_decrease_in_source_order"], 1)
        self.assertEqual(per_match["matches_with_any_seconds_left_increase_in_source_order"], 1)

    def test_interleaved_matches_keep_independent_source_row_order(self):
        rows = [
            record(match_id="private-A", turn_no=1, seconds=3),
            record(match_id="private-B", turn_no=8, seconds=7),
            record(match_id="private-A", turn_no=2, seconds=2),
            record(match_id="private-B", turn_no=6, seconds=9),
        ]
        summary = chronology.summarize_turn_chronology(rows, expected_rows=4)
        adjacency = summary["source_row_order_adjacency"]

        # Rows from different matches are never compared to each other.
        self.assertEqual(adjacency["adjacent_same_match_row_pairs"], 2)
        self.assertEqual(adjacency["turn_no_transition_counts"], {
            "increase_by_one": 1,
            "decrease_by_more_than_one": 1,
        })
        self.assertEqual(adjacency["seconds_left_transition_counts"], {
            "decrease": 1,
            "increase": 1,
        })

    def test_extreme_finite_numbers_do_not_overflow_transition_comparison(self):
        summary = chronology.summarize_turn_chronology([
            record(match_id="private-extreme", turn_no=10 ** 400, seconds=10 ** 400),
            record(match_id="private-extreme", turn_no=1e308, seconds=1e308),
        ], expected_rows=2)
        adjacency = summary["source_row_order_adjacency"]
        self.assertEqual(adjacency["turn_no_transition_counts"], {
            "decrease_by_more_than_one": 1
        })
        self.assertEqual(adjacency["seconds_left_transition_counts"], {
            "decrease": 1
        })

    def test_turn_key_and_my_turn_transitions_are_aggregated_without_identity(self):
        rows = [
            record(match_id="private-A", turn_key="private-key-A1", my_turn=True),
            record(match_id="private-A", turn_key="private-key-A1", my_turn=True),
            record(match_id="private-A", turn_key="private-key-A2", my_turn=False),
            record(match_id="private-A", turn_key="", my_turn=False),
            record(match_id="private-A", turn_key="private-key-A3", my_turn=True),
            record(match_id="private-A", turn_key="private-key-A3", my_turn=False),
            record(match_id="private-B", turn_key="private-key-B1", my_turn=False),
            record(match_id="private-B", turn_key="private-key-B2", my_turn=True),
        ]
        summary = chronology.summarize_turn_chronology(rows, expected_rows=8)
        fields = summary["field_state_counts"]
        self.assertEqual(fields["turn.key"]["states"], {"empty_string": 1, "nonempty_string": 7})
        self.assertEqual(fields["myTurn"]["states"], {"boolean_false": 4, "boolean_true": 4})
        for field in fields.values():
            self.assertEqual(sum(field["states"].values()), field["row_denominator"])

        adjacency = summary["source_row_order_adjacency"]
        self.assertEqual(adjacency["adjacent_same_match_row_pairs"], 6)
        self.assertEqual(adjacency["turn_key_transition_denominator"], 6)
        self.assertEqual(adjacency["turn_key_transition_counts"], {
            "not_both_nonempty_strings": 2,
            "same_key": 2,
            "changed_key": 2,
        })
        self.assertEqual(adjacency["my_turn_transition_denominator"], 6)
        self.assertEqual(adjacency["my_turn_transition_counts"], {
            "same_true": 1,
            "same_false": 1,
            "true_to_false": 2,
            "false_to_true": 2,
        })
        joint = {
            (row["turn_key_transition"], row["my_turn_transition"]): row["adjacent_row_pairs"]
            for row in adjacency["joint_nonempty_turn_key_boolean_my_turn_transition_counts"]
        }
        self.assertEqual(adjacency["joint_nonempty_turn_key_boolean_my_turn_pair_denominator"], 4)
        self.assertEqual(joint, {
            ("same_key", "same_true"): 1,
            ("changed_key", "true_to_false"): 1,
            ("same_key", "true_to_false"): 1,
            ("changed_key", "false_to_true"): 1,
        })

        per_match = summary["per_match_aggregate_counts"]
        self.assertEqual(per_match["matches_with_multiple_distinct_turn_keys"], 2)
        self.assertEqual(per_match["matches_with_any_turn_key_change_in_source_order"], 2)
        self.assertEqual(per_match["matches_with_any_my_turn_true"], 2)
        self.assertEqual(per_match["matches_with_any_my_turn_false"], 2)
        self.assertEqual(per_match["matches_with_any_my_turn_boolean_change_in_source_order"], 2)

        encoded = json.dumps(summary, sort_keys=True)
        for private in ("private-A", "private-B", "private-key-A1", "private-key-A2", "private-key-B2"):
            self.assertNotIn(private, encoded)

    def test_turn_key_and_my_turn_missing_null_and_malformed_states_are_distinct(self):
        rows = [
            record(match_id="k1"),
            record(match_id="k2", turn_key=None, my_turn=None),
            record(match_id="k3", turn_key="", my_turn=0),
            record(match_id="k4", turn_key={"key": "nested"}, my_turn="false"),
            record(match_id="k5", turn_key="known-string", my_turn=False),
        ]
        summary = chronology.summarize_turn_chronology(rows, expected_rows=5)
        self.assertEqual(summary["field_state_counts"]["turn.key"]["states"], {
            "missing": 1, "null": 1, "empty_string": 1, "nonempty_string": 1, "malformed_type": 1
        })
        self.assertEqual(summary["field_state_counts"]["myTurn"]["states"], {
            "missing": 1, "null": 1, "malformed_type": 2, "boolean_false": 1
        })
        self.assertEqual(summary["source_row_order_adjacency"]["turn_key_transition_counts"], {})
        self.assertEqual(summary["source_row_order_adjacency"]["my_turn_transition_counts"], {})

    def test_whitespace_only_match_ids_and_turn_keys_remain_distinct(self):
        rows = [
            record(match_id="   ", turn_key="  ", my_turn=True),
            record(match_id="   ", turn_key="  ", my_turn=False),
            record(match_id="match-A", turn_key=" ", my_turn=True),
            record(match_id="match-A", turn_key="opaque-key", my_turn=False),
        ]
        summary = chronology.summarize_turn_chronology(rows, expected_rows=4)
        fields = summary["field_state_counts"]
        self.assertEqual(fields["matchId"]["states"], {
            "whitespace_only_string": 2, "nonempty_string": 2
        })
        self.assertEqual(fields["turn.key"]["states"], {
            "whitespace_only_string": 3, "nonempty_string": 1
        })
        self.assertEqual(summary["grouping"]["rows_with_valid_match_id"], 2)
        self.assertEqual(summary["grouping"]["rows_without_valid_match_id"], 2)
        self.assertEqual(summary["grouping"]["distinct_match_groups"], 1)
        adjacency = summary["source_row_order_adjacency"]
        self.assertEqual(adjacency["adjacent_same_match_row_pairs"], 1)
        self.assertEqual(adjacency["turn_key_transition_counts"], {
            "not_both_nonempty_strings": 1
        })
        self.assertEqual(adjacency["my_turn_transition_counts"], {
            "true_to_false": 1
        })
        self.assertEqual(summary["per_match_aggregate_counts"]["match_group_denominator"], 1)

    def test_absent_null_zero_false_malformed_fractional_and_nonfinite_are_distinct(self):
        rows = [
            record(match_id="m0", turn_no=0, seconds=0),
            record(match_id="m1", turn_no=-2, seconds=-1),
            record(match_id="m2", turn_no=1.5, seconds=2.5),
            record(match_id="m3", turn_no=None, seconds=None),
            record(match_id="m4", omit_turn_no=True, omit_seconds=True),
            record(match_id="m5", turn_no=True, seconds=False),
            record(match_id="m6", turn_no="4", seconds="12"),
            record(match_id="m7", turn_no=math.inf, seconds=math.nan),
        ]
        summary = chronology.summarize_turn_chronology(rows, expected_rows=8)
        fields = summary["field_state_counts"]

        self.assertEqual(fields["turnNo"]["states"], {
            "missing": 1,
            "null": 1,
            "malformed_type": 2,
            "malformed_number": 1,
            "number_zero": 1,
            "number_negative_integer": 1,
            "number_positive_fractional": 1,
        })
        self.assertEqual(fields["turn.secondsLeft"]["states"], {
            "missing": 1,
            "null": 1,
            "malformed_type": 2,
            "malformed_number": 1,
            "number_zero": 1,
            "number_negative_integer": 1,
            "number_positive_fractional": 1,
        })
        self.assertEqual(summary["source_row_order_adjacency"]["adjacent_same_match_row_pairs"], 0)
        for field in fields.values():
            self.assertEqual(sum(field["states"].values()), 8)
            self.assertEqual(field["row_denominator"], 8)

    def test_match_id_grouping_is_exact_nonempty_string_only(self):
        rows = [
            record(match_id="private-valid", turn_no=1, seconds=1),
            record(match_id="private-valid", turn_no=2, seconds=2),
            record(match_id="", turn_no=8, seconds=8),
            record(match_id=None, turn_no=8, seconds=8),
            record(match_id=42, turn_no=8, seconds=8),
            {"d": {"turnNo": 9, "turn": {"secondsLeft": 9}}},
        ]
        summary = chronology.summarize_turn_chronology(rows, expected_rows=6)
        grouping = summary["grouping"]
        self.assertEqual(grouping["rows_with_valid_match_id"], 2)
        self.assertEqual(grouping["rows_without_valid_match_id"], 4)
        self.assertEqual(grouping["distinct_match_groups"], 1)
        self.assertEqual(summary["source_row_order_adjacency"]["adjacent_same_match_row_pairs"], 1)
        self.assertEqual(summary["source_row_order_adjacency"]["turn_no_transition_counts"], {
            "increase_by_one": 1
        })

    def test_match_ids_turn_numbers_and_seconds_values_never_appear_in_report(self):
        rows = [
            record(
                match_id="private-match-value-987654",
                turn_no=987654321.125,
                seconds=123456789.25,
            ),
            record(
                match_id="private-match-value-987654",
                turn_no=987654322.125,
                seconds=123456788.25,
            ),
        ]
        encoded = json.dumps(chronology.summarize_turn_chronology(rows, expected_rows=2), sort_keys=True)
        for private in (
            "private-match-value-987654",
            "987654321.125",
            "987654322.125",
            "123456789.25",
            "123456788.25",
        ):
            self.assertNotIn(private, encoded)
        self.assertIn("Parquet_iteration_order_within_matchId_group_only", encoded)
        self.assertIn("not_established", encoded)

    def test_invalid_denominators_and_non_object_records_fail_closed(self):
        with self.assertRaisesRegex(chronology.TurnChronologyError, "expected turns row count"):
            chronology.summarize_turn_chronology([], expected_rows=True)
        with self.assertRaisesRegex(chronology.TurnChronologyError, "object payload"):
            chronology.summarize_turn_chronology([{}], expected_rows=1)
        with self.assertRaisesRegex(chronology.TurnChronologyError, "not an object"):
            chronology.summarize_turn_chronology([None], expected_rows=1)
        with self.assertRaisesRegex(chronology.TurnChronologyError, "row count"):
            chronology.summarize_turn_chronology([record()], expected_rows=2)

    def test_report_denominators_reconcile(self):
        rows = [
            record(match_id="match-A", turn_no=1, seconds=4),
            record(match_id="match-A", turn_no=2, seconds=None),
            record(match_id="match-A", omit_turn_no=True, seconds=0),
            record(match_id="match-B", turn_no=9, seconds=2),
            record(match_id="match-B", turn_no=8, seconds=1),
        ]
        summary = chronology.summarize_turn_chronology(rows, expected_rows=5)
        grouping = summary["grouping"]
        adjacency = summary["source_row_order_adjacency"]
        per_match = summary["per_match_aggregate_counts"]

        self.assertEqual(
            grouping["rows_with_valid_match_id"] + grouping["rows_without_valid_match_id"],
            5,
        )
        self.assertEqual(
            sum(grouping["rows_per_match_group_bucket_counts"].values()),
            grouping["distinct_match_groups"],
        )
        self.assertEqual(
            sum(adjacency["turn_no_transition_counts"].values()),
            adjacency["turn_no_transition_denominator"],
        )
        self.assertEqual(
            sum(adjacency["seconds_left_transition_counts"].values()),
            adjacency["seconds_left_transition_denominator"],
        )
        self.assertLessEqual(
            adjacency["joint_finite_turn_no_seconds_left_pair_denominator"],
            adjacency["adjacent_same_match_row_pairs"],
        )
        for field in summary["field_state_counts"].values():
            self.assertEqual(sum(field["states"].values()), field["row_denominator"])
        for key, value in per_match.items():
            if key.startswith("matches_"):
                self.assertGreaterEqual(value, 0)
                self.assertLessEqual(value, per_match["match_group_denominator"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
