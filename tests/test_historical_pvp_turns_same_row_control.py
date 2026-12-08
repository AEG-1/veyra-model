from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))
import summarize_turns_same_row_control as turns


def record(
    *,
    match_id="private-match-A",
    turn_no=3,
    turn_key="private-turn-key-A",
    my_turn=True,
    alive=True,
    side="ally",
    slot=1,
    seconds=0,
    skills=None,
    units=None,
):
    if skills is None:
        skills = []
    if units is None:
        units = [
            {"key": turn_key, "side": side, "slot": slot},
            {"key": "private-other-turn-key", "side": "enemy", "slot": 2},
        ]
    return {
        "d": {
            "matchId": match_id,
            "turnNo": turn_no,
            "myTurn": my_turn,
            "me": {"alive": alive, "skills": skills},
            "turn": {
                "key": turn_key,
                "side": side,
                "slot": slot,
                "secondsLeft": seconds,
            },
            "units": units,
        }
    }


class TurnsSameRowControlTests(unittest.TestCase):
    def test_turn_key_maps_to_unique_same_row_roster_actor(self):
        summary = turns.summarize_turn_records([
            record(),
            record(turn_key="private-actor-B", side="enemy", slot=2, turn_no=4),
            record(turn_key="private-actor-A", skills=[{"name": "private-skill-marker"}]),
        ], expected_rows=3)

        binding = summary["same_row_turn_roster_binding"]
        self.assertEqual(binding["rows_by_turn_key_roster_status"], {"matched_unique": 3})
        self.assertEqual(binding["rows_by_turn_side_vs_matched_roster_side"], {"same_side": 3})
        self.assertEqual(binding["rows_by_turn_slot_vs_matched_roster_slot"], {"same_slot": 3})
        cardinality = summary["match_turn_key_value_cardinality"]
        self.assertEqual(cardinality["distinct_match_keys"], 1)
        self.assertEqual(cardinality["distinct_turn_key_values_across_corpus"], 2)
        self.assertEqual(cardinality["matches_with_multiple_distinct_turn_key_values"], 1)
        self.assertEqual(cardinality["duplicate_match_turn_number_turn_key_tuple_groups"], 1)
        self.assertEqual(cardinality["duplicate_rows_beyond_first_in_match_turn_number_turn_key_tuples"], 1)

    def test_reused_turn_key_strings_are_not_treated_as_unique_people(self):
        summary = turns.summarize_turn_records([
            record(match_id="private-match-A", turn_key="reused-turn-key", turn_no=1),
            record(match_id="private-match-B", turn_key="reused-turn-key", turn_no=1),
        ], expected_rows=2)

        cardinality = summary["match_turn_key_value_cardinality"]
        self.assertEqual(cardinality["distinct_turn_key_values_across_corpus"], 1,
            "the corpus-wide count is literal distinct d.turn.key strings, not people")
        self.assertEqual(cardinality["distinct_turn_key_values_per_match_bucket_counts"], {"one": 2})
        self.assertEqual(cardinality["matches_with_multiple_distinct_turn_key_values"], 0)
        self.assertEqual(cardinality["match_turn_number_groups_with_multiple_turn_key_values"], 0)

    def test_side_and_slot_mismatches_are_counted_not_normalized_away(self):
        summary = turns.summarize_turn_records([
            record(side="ally", slot=1, units=[
                {"key": "private-actor-A", "side": "enemy", "slot": 2}
            ])
        ], expected_rows=1)
        binding = summary["same_row_turn_roster_binding"]
        self.assertEqual(binding["rows_by_turn_key_roster_status"], {"matched_unique": 1})
        self.assertEqual(binding["rows_by_turn_side_vs_matched_roster_side"], {"side_mismatch": 1})
        self.assertEqual(binding["rows_by_turn_slot_vs_matched_roster_slot"], {"slot_mismatch": 1})

    def test_missing_null_empty_zero_false_and_malformed_states_are_distinct(self):
        empty = record(my_turn=False, alive=False, turn_key="", side="", slot=0, seconds=0, skills=[], units=[])
        nulls = {
            "d": {
                "matchId": "private-match-B",
                "turnNo": 1,
                "myTurn": None,
                "me": {"alive": None, "skills": None},
                "turn": {"key": None, "side": None, "slot": None, "secondsLeft": None},
                "units": None,
            }
        }
        malformed = {
            "d": {
                "matchId": "private-match-C",
                "turnNo": "one",
                "myTurn": "true",
                "me": {"alive": 0, "skills": "none"},
                "turn": {"key": 9, "side": 1, "slot": "1", "secondsLeft": "0"},
                "units": [{"key": "private-malformed-actor", "side": "unpublished-side"}],
            }
        }
        missing = {"d": {"matchId": "private-match-D"}}
        summary = turns.summarize_turn_records(
            [record(), empty, nulls, malformed, missing], expected_rows=5
        )
        fields = summary["field_state_counts"]

        self.assertEqual(fields["myTurn"]["states"], {
            "boolean_true": 1, "boolean_false": 1, "null": 1,
            "malformed_type": 1, "missing": 1
        })
        self.assertEqual(fields["meAlive"]["states"], {
            "boolean_true": 1, "boolean_false": 1, "null": 1,
            "malformed_type": 1, "missing": 1
        })
        self.assertEqual(fields["turnKey"]["states"], {
            "nonempty_string": 1, "empty_string": 1, "null": 1,
            "malformed_type": 1, "missing": 1
        })
        self.assertEqual(fields["turnSide"]["states"], {
            "ally": 1, "empty": 1, "null": 1, "malformed_type": 1, "missing": 1
        })
        self.assertEqual(fields["turnSlot"]["states"], {
            "number_positive": 1, "number_zero": 1, "null": 1,
            "malformed_type": 1, "missing": 1
        })
        self.assertEqual(fields["secondsLeft"]["states"], {
            "number_zero": 2, "null": 1, "malformed_type": 1, "missing": 1
        })
        self.assertEqual(fields["meSkills"]["states"], {
            "empty_array": 2, "null": 1, "malformed_type": 1, "missing": 1
        })
        self.assertEqual(fields["units"]["states"], {
            "nonempty_array": 2, "empty_array": 1, "null": 1, "missing": 1
        })

    def test_duplicate_missing_and_unavailable_roster_keys_are_separate(self):
        records = [
            record(turn_key="private-duplicate", units=[
                {"key": "private-duplicate", "side": "ally", "slot": 1},
                {"key": "private-duplicate", "side": "ally", "slot": 1},
            ]),
            record(turn_key="private-not-present", units=[
                {"key": "private-other", "side": "enemy", "slot": 2},
            ]),
            record(turn_key="", units=[]),
            record(turn_key="private-malformed", units="not-an-array"),
        ]
        summary = turns.summarize_turn_records(records, expected_rows=4)
        self.assertEqual(summary["same_row_turn_roster_binding"]["rows_by_turn_key_roster_status"], {
            "duplicate_roster_key_match": 1,
            "no_roster_key_match": 1,
            "turn_key_unavailable": 1,
            "units_malformed": 1,
        })

    def test_private_ids_and_values_never_appear_in_aggregate(self):
        summary = turns.summarize_turn_records([
            record(
                match_id="private-match-value-887",
                turn_key="private-actor-value-992",
                units=[
                    {"key": "private-actor-value-992", "side": "ally", "slot": 1},
                    {"key": "private-target-value-111", "side": "enemy", "slot": 2},
                ],
                skills=[{"id": "private-skill-id", "name": "private-skill-name"}],
            )
        ], expected_rows=1)
        encoded = json.dumps(summary, sort_keys=True)
        for private in (
            "private-match-value-887",
            "private-actor-value-992",
            "private-target-value-111",
            "private-skill-id",
            "private-skill-name",
        ):
            self.assertNotIn(private, encoded)

    def test_malformed_records_and_denominator_mismatch_fail_closed(self):
        with self.assertRaisesRegex(turns.TurnsCrossTabError, "object payload"):
            turns.summarize_turn_records([{}], expected_rows=1)
        with self.assertRaisesRegex(turns.TurnsCrossTabError, "row count"):
            turns.summarize_turn_records([record()], expected_rows=2)

    def test_all_row_level_denominators_reconcile(self):
        summary = turns.summarize_turn_records([
            record(my_turn=True, alive=True, side="ally"),
            record(my_turn=False, alive=False, side="enemy", turn_key="private-actor-B", slot=2),
            record(my_turn=None, alive=False, side="other", turn_key="private-actor-C", slot=3),
        ], expected_rows=3)
        self.assertEqual(sum(cell["rows"] for cell in summary["tuple_cells"]), 3)
        for field in summary["field_state_counts"].values():
            self.assertEqual(field["rows_present"] + field["rows_absent"], 3)
            self.assertEqual(sum(field["states"].values()), 3)
        for side in summary["same_row_turn_roster_binding"]["unit_side_count_buckets_per_turn_row"].values():
            self.assertEqual(sum(side.values()), 3)


if __name__ == "__main__":
    unittest.main(verbosity=2)
