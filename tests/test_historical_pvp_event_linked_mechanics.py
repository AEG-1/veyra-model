from __future__ import annotations

import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))
import summarize_event_linked_mechanics as analyzer  # noqa: E402


def log_row(log_id: int, kind: str, details: dict | None, match_id: str = "private-match") -> dict:
    return {"d": {"matchId": match_id, "logId": log_id, "kind": kind, "details": details}}


class EventLinkedMechanicsTests(unittest.TestCase):
    def test_same_event_rare_proc_poison_heal_and_tick_joins(self) -> None:
        actor = {"key": "private-actor-key", "side": "ally"}
        target = {"key": "private-target-key", "side": "enemy"}
        skill = {"name": "Private Skill Name", "id": 1234, "cost": 9}
        rows = [
            log_row(1, "attack", {
                "kind": "attack", "actor": actor, "target": target, "skill": skill,
                "formula": {
                    "poisoner_instinct_chance": 0.25,
                    "power23_proc_bonus": 1.5,
                    "power23_hunter_proc_bonus": 0,
                    "free_token_proc": False,
                    "free_token_chance": 0,
                    "target_poisoned_before_exchange": 1,
                },
            }),
            log_row(2, "heal", {
                "kind": "heal", "actor": actor, "target": target,
                "skill": {"name": "Private Heal", "id": 8, "cost": 5},
                "formula": {"poison_healing_reduction_active": 1},
            }),
            log_row(3, "effect_tick", {
                "kind": "status", "target": target,
                "formula": {
                    "raw_tick_damage": 32,
                    "tick_damage_preview": 40,
                    "tick_max_hp_rate": 0.1,
                    "turns_left": 1,
                    "duration_turns": 2,
                },
            }),
            log_row(4, "effect_apply", {
                "kind": "status", "target": target,
                "formula": {"shield_duration_full_turns": 2, "duration_full_turns": 1},
            }),
        ]

        rows[0]["d"]["id"] = "private-row-identifier"
        rows[0]["d"]["turnNo"] = 7
        report = analyzer.summarize_event_linked_mechanics(rows, expected_rows=4)
        self.assertEqual(report["schema"], analyzer.SCHEMA)
        self.assertEqual(report["logs_rows"], 4)

        poisoner = report["signals"]["poisoner_instinct_chance"]
        self.assertEqual(poisoner["rows_with_field"], 1)
        self.assertEqual(poisoner["source_state_counts"]["number_positive"], 1)
        self.assertEqual(poisoner["same_event_event_kind_counts"], {"attack": 1})
        self.assertEqual(poisoner["same_event_actor_target_relation_counts"], {"opposing_sides": 1})
        self.assertEqual(poisoner["distinct_matches_with_field"], 1)
        self.assertEqual(poisoner["distinct_match_actor_keys_with_field"], 1)
        self.assertEqual(poisoner["distinct_match_target_keys_with_field"], 1)
        self.assertEqual(poisoner["distinct_match_actor_target_pairs_with_field"], 1)
        self.assertEqual(poisoner["same_event_cursor_shape_counts"], {
            "log_id": {"number_positive": 1},
            "match_id": {"nonempty_string": 1},
            "row_id": {"nonempty_string": 1},
            "turn_no": {"number_positive": 1},
        })
        self.assertTrue(report["scope"]["cursor_shape_categories_emitted"])
        self.assertFalse(report["scope"]["timestamps_or_log_ids_emitted"])

        proc_pair = next(
            pair for pair in report["same_event_signal_pairs"]
            if pair["left_field"] == "free_token_proc"
            and pair["right_field"] == "free_token_chance"
        )
        self.assertEqual(proc_pair["rows_with_both_fields"], 1)
        self.assertEqual(proc_pair["same_event_value_shape_pairs"], [{
            "left_shape": "boolean_false", "right_shape": "number_zero", "rows": 1
        }])

        self.assertEqual(report["signals"]["poison_healing_reduction_active"]["same_event_event_kind_counts"], {"heal": 1})
        self.assertEqual(report["signals"]["raw_tick_damage"]["same_event_event_kind_counts"], {"effect_tick": 1})
        self.assertEqual(report["signals"]["tick_damage_preview"]["rows_with_field"], 1)
        self.assertEqual(report["signals"]["duration_turns"]["rows_with_field"], 1)
        self.assertEqual(report["signals"]["shield_duration_full_turns"]["same_event_event_kind_counts"], {"effect_apply": 1})

        serialized = json.dumps(report, sort_keys=True)
        for forbidden in (
            "private-match", "private-row-identifier", "private-actor-key", "private-target-key",
            "Private Skill Name", "Private Heal", "0.25", "1.5", "1234",
        ):
            self.assertNotIn(forbidden, serialized)
        self.assertFalse(report["scope"]["raw_values_emitted"])
        self.assertFalse(report["scope"]["actor_target_keys_emitted"])
        self.assertFalse(report["scope"]["chronology_or_turn_order_inferred"])

    def test_absent_formula_and_null_formula_remain_distinct(self) -> None:
        rows = [
            log_row(1, "attack", {"kind": "attack"}),
            log_row(2, "attack", {"kind": "attack", "formula": None}),
            log_row(3, "attack", {"kind": "attack", "formula": {}}),
            log_row(4, "attack", None),
        ]
        report = analyzer.summarize_event_linked_mechanics(rows, expected_rows=4)
        states = report["signals"]["poisoner_instinct_chance"]["source_state_counts"]
        self.assertEqual(states["parent_missing"], 1)
        self.assertEqual(states["parent_null"], 2)
        self.assertEqual(states["missing"], 1)
        self.assertEqual(report["signals"]["poisoner_instinct_chance"]["rows_with_field"], 0)

    def test_details_and_formula_parent_source_states_are_not_collapsed(self) -> None:
        rows = [
            {"d": {"matchId": "m", "logId": 1, "kind": "attack"}},
            log_row(2, "attack", None),
            log_row(3, "attack", "malformed-details"),
            log_row(4, "attack", []),
            log_row(5, "attack", {"kind": "attack", "formula": None}),
            log_row(6, "attack", {"kind": "attack", "formula": "malformed-formula"}),
            log_row(7, "attack", {"kind": "attack", "formula": []}),
            log_row(8, "attack", {"kind": "attack", "formula": {}}),
        ]
        report = analyzer.summarize_event_linked_mechanics(rows, expected_rows=8)
        signal = report["signals"]["raw_tick_damage"]
        self.assertEqual(signal["source_state_counts"], {
            "parent_empty_array": 2,
            "parent_missing": 1,
            "parent_null": 2,
            "parent_nonempty_string": 2,
            "missing": 1,
        })
        self.assertEqual(signal["rows_with_field"], 0)
        self.assertEqual(signal["rows_without_field_or_valid_formula_parent"], 8)

    def test_cursor_source_states_are_joined_without_emitting_values(self) -> None:
        details = {"kind": "damage", "formula": {"raw_tick_damage": 271828}}
        rows = [
            log_row(314159, "damage", details, "private-match-a"),
            log_row(2, "damage", details, "private-match-b"),
            log_row(3, "damage", details, "private-match-c"),
            log_row(4, "damage", details, "private-match-d"),
        ]
        rows[0]["d"]["id"] = "private-row-id"
        rows[0]["d"]["turnNo"] = 5

        rows[1]["d"]["matchId"] = None
        rows[1]["d"]["logId"] = None
        rows[1]["d"]["id"] = None
        rows[1]["d"]["turnNo"] = None

        for key in ("matchId", "logId", "id", "turnNo"):
            rows[2]["d"].pop(key)

        rows[3]["d"]["matchId"] = []
        rows[3]["d"]["logId"] = {"private": "cursor"}
        rows[3]["d"]["id"] = True
        rows[3]["d"]["turnNo"] = "private-turn"

        report = analyzer.summarize_event_linked_mechanics(rows, expected_rows=4)
        signal = report["signals"]["raw_tick_damage"]
        cursor = signal["same_event_cursor_shape_counts"]
        self.assertEqual(cursor["match_id"], {
            "empty_array": 1, "missing": 1, "nonempty_string": 1, "null": 1,
        })
        self.assertEqual(cursor["row_id"], {
            "boolean_true": 1, "missing": 1, "nonempty_string": 1, "null": 1,
        })
        self.assertEqual(cursor["log_id"], {
            "nonempty_object": 1, "missing": 1, "number_positive": 1, "null": 1,
        })
        self.assertEqual(cursor["turn_no"], {
            "missing": 1, "nonempty_string": 1, "null": 1, "number_positive": 1,
        })
        for field_counts in cursor.values():
            self.assertEqual(sum(field_counts.values()), signal["rows_with_field"])

        serialized = json.dumps(report, sort_keys=True)
        for forbidden in (
            "private-match", "private-row-id", "private-turn", "private",
            "314159", "271828", "cursor",
        ):
            self.assertNotIn(forbidden, serialized)

    def test_context_signature_limit_fails_closed(self) -> None:
        rows = [
            log_row(1, "attack", {"kind": "attack", "formula": {"raw_tick_damage": 1}}),
            log_row(2, "heal", {"kind": "heal", "formula": {"raw_tick_damage": 1}}),
        ]
        with self.assertRaisesRegex(analyzer.EventLinkedMechanicsError, "context signatures"):
            analyzer.summarize_event_linked_mechanics(
                rows, expected_rows=2, max_context_signatures=1
            )

    def test_pinned_row_denominator_is_enforced(self) -> None:
        with self.assertRaisesRegex(analyzer.EventLinkedMechanicsError, "row count"):
            analyzer.summarize_event_linked_mechanics([], expected_rows=1)


if __name__ == "__main__":
    unittest.main()
