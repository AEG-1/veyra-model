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
            "private-match", "private-actor-key", "private-target-key",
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

    def test_event_row_cursor_and_turn_source_states_are_in_same_event_signature(self) -> None:
        rows = [
            {"d": {
                "matchId": "private-match", "logId": 12, "id": 13, "turnNo": 7,
                "kind": "attack",
                "details": {"kind": "attack", "formula": {"poisoner_instinct_chance": 0.2}},
            }},
            {"d": {
                "matchId": None, "logId": None, "id": "private-event-id", "turnNo": "7",
                "kind": "attack",
                "details": {"kind": "attack", "formula": {"poisoner_instinct_chance": 0.3}},
            }},
            {"d": {
                "kind": "attack",
                "details": {"kind": "attack", "formula": {"poisoner_instinct_chance": 0.4}},
            }},
            {"d": {
                "matchId": [], "logId": {}, "id": False, "turnNo": None,
                "kind": "attack",
                "details": {"kind": "attack", "formula": {"poisoner_instinct_chance": 0.5}},
            }},
            {"d": {
                "matchId": True, "logId": -1, "id": "", "turnNo": [1],
                "kind": "attack",
                "details": {"kind": "attack", "formula": {"poisoner_instinct_chance": 0.6}},
            }},
        ]
        report = analyzer.summarize_event_linked_mechanics(rows, expected_rows=5)
        signal = report["signals"]["poisoner_instinct_chance"]
        expected = {
            "logId": {
                "number_positive": 1, "null": 1, "missing": 1,
                "empty_object": 1, "number_negative": 1,
            },
            "id": {
                "number_positive": 1, "nonempty_string": 1, "missing": 1,
                "boolean_false": 1, "empty_string": 1,
            },
            "turnNo": {
                "number_positive": 1, "nonempty_string": 1, "missing": 1,
                "null": 1, "nonempty_array": 1,
            },
            "matchId": {
                "nonempty_string": 1, "null": 1, "missing": 1,
                "empty_array": 1, "boolean_true": 1,
            },
        }
        self.assertEqual(signal["rows_with_field"], 5)
        self.assertEqual(signal["same_event_row_context_state_counts"], expected)
        for signature in signal["same_event_context_signatures"]:
            for name in ("log_id_state", "event_id_state", "turn_no_state", "match_id_state"):
                self.assertIn(name, signature)

        serialized = json.dumps(report, sort_keys=True)
        for forbidden in ("private-match", "private-event-id", '"logId": 12', '"turnNo": 7'):
            self.assertNotIn(forbidden, serialized)
        for field in ("logId", "id", "turnNo", "matchId"):
            self.assertEqual(
                sum(signal["same_event_row_context_state_counts"][field].values()), 5
            )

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
