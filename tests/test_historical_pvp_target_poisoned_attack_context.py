"""Synthetic privacy and denominator contracts for target-poisoned attack context."""
import json
import unittest

from scripts.historical_pvp_corpus.summarize_raw_linked_mechanics import (
    RawLinkedMechanicsError,
    render_markdown,
    summarize_raw_linked_mechanics,
)


class TargetPoisonedAttackContextTests(unittest.TestCase):
    def test_typed_join_canonical_codes_denominators_and_redaction(self) -> None:
        raw = [
            {
                "d": {
                    "matchId": "private-target-poison-match",
                    "state": {
                        "new_logs": [
                            {
                                "id": 201,
                                "details": {
                                    "kind": "attack",
                                    "actor": {"key": "private-actor-one", "side": "ally"},
                                    "target": {"key": "private-target-one", "side": "enemy"},
                                    "skill": {"name": "Fireball", "id": 701, "cost": 8},
                                    "formula": {"target_poisoned_before_exchange": True},
                                },
                            },
                            {
                                "id": 202,
                                "details": {
                                    "kind": "attack",
                                    "actor": {"key": "private-actor-two", "side": "ally"},
                                    "target": {"key": "private-target-two", "side": "enemy"},
                                    "skill": {"name": "Private Unlisted Skill", "id": 702, "cost": 9},
                                    "formula": {"target_poisoned_before_exchange": False},
                                },
                            },
                            {
                                "id": 203,
                                "details": {
                                    "kind": "attack",
                                    "actor": {"key": "private-actor-three", "side": "ally"},
                                    "target": {"key": "private-target-three", "side": "enemy"},
                                    "skill": {"name": "Fireball", "id": 701, "cost": 8},
                                    "formula": {"target_poisoned_before_exchange": True},
                                },
                            },
                            {
                                "id": 204,
                                "details": {
                                    "kind": "attack",
                                    "actor": {"key": "private-actor-four", "side": "ally"},
                                    "target": {"key": "private-target-four", "side": "enemy"},
                                    "skill": {"name": "Fireball", "id": 701, "cost": 8},
                                    "formula": {"target_poisoned_before_exchange": True},
                                },
                            },
                            {
                                "details": {
                                    "kind": "attack",
                                    "actor": {"key": "private-actor-without-id", "side": "ally"},
                                    "target": {"key": "private-target-without-id", "side": "enemy"},
                                    "skill": {"name": "Fireball", "id": 701, "cost": 8},
                                    "formula": {"target_poisoned_before_exchange": True},
                                },
                            },
                        ],
                    },
                },
            },
            {
                "d": {
                    "state": {
                        "new_logs": [
                            {
                                "id": 206,
                                "details": {
                                    "kind": "attack",
                                    "actor": {"key": "private-actor-without-match", "side": "ally"},
                                    "target": {"key": "private-target-without-match", "side": "enemy"},
                                    "skill": {"name": "Fireball", "id": 701, "cost": 8},
                                    "formula": {"target_poisoned_before_exchange": True},
                                },
                            },
                        ],
                    },
                },
            },
        ]
        logs = [
            {
                "d": {
                    "matchId": "private-target-poison-match",
                    "logId": 201,
                    "kind": "attack",
                    "details": {
                        "kind": "attack",
                        "actor": {"key": "private-actor-one", "side": "ally"},
                        "target": {"key": "private-target-one", "side": "enemy"},
                        "skill": {"name": "Fireball", "id": 701, "cost": 8},
                        "formula": {"target_poisoned_before_exchange": True},
                    },
                },
            },
            {
                "d": {
                    "matchId": "private-target-poison-match",
                    "logId": 202,
                    "kind": "attack",
                    "details": {
                        "kind": "attack",
                        "actor": {"key": "private-other-actor", "side": "ally"},
                        "target": {"key": "private-other-target", "side": "enemy"},
                        "skill": {"name": "Private Unlisted Skill", "id": 999, "cost": 9},
                        "formula": {},
                    },
                },
            },
            {
                "d": {
                    "matchId": "private-target-poison-match",
                    "logId": 204,
                    "kind": "attack",
                    "details": {"kind": "attack", "formula": {}},
                },
            },
            {
                "d": {
                    "matchId": "private-target-poison-match",
                    "logId": 204,
                    "kind": "attack",
                    "details": {"kind": "attack", "formula": {}},
                },
            },
        ]

        report = summarize_raw_linked_mechanics(
            raw,
            logs,
            expected_raw_rows=2,
            expected_log_rows=4,
            canonical_skill_aliases={"Fireball": "catalog_skill_001"},
        )
        self.assertEqual(report["schema"], "veyra.historical_pvp_raw_linked_mechanics.v6")
        item = report["target_poisoned_attack_context"]
        self.assertEqual(item["raw_attack_event_occurrences_with_signal"], 6)
        self.assertEqual(item["raw_attack_event_occurrences_with_valid_typed_same_match_candidate"], 4)
        self.assertEqual(item["raw_signal_occurrences_without_valid_event_id"], 1)
        self.assertEqual(item["raw_signal_occurrences_without_valid_match_id"], 1)
        self.assertEqual(item["raw_signal_source_state_counts"], {"boolean_false": 1, "boolean_true": 5})
        self.assertEqual(item["candidate_pairs_by_join_outcome"], {
            "no_log_row": 1,
            "one_log_row": 2,
            "ambiguous_multiple_log_rows": 1,
        })
        self.assertEqual(item["embedded_event_occurrences_by_join_outcome"], {
            "no_log_row": 1,
            "one_log_row": 2,
            "ambiguous_multiple_log_rows": 1,
        })
        self.assertEqual(item["uniquely_linked_embedded_event_occurrences"], 2)
        self.assertEqual(item["raw_canonical_skill_code_counts"], {
            "catalog_skill_001": 5,
            "unrecognized_string": 1,
        })
        self.assertEqual(item["uniquely_linked_embedded_canonical_skill_code_counts"], {
            "catalog_skill_001": 1,
            "unrecognized_string": 1,
        })
        self.assertEqual(item["uniquely_linked_standalone_canonical_skill_code_counts"], {
            "catalog_skill_001": 1,
            "unrecognized_string": 1,
        })
        self.assertEqual(item["actor_key_value_relation_counts"]["same_value"], 1)
        self.assertEqual(item["actor_key_value_relation_counts"]["different_value"], 1)
        self.assertEqual(item["target_key_value_relation_counts"]["same_value"], 1)
        self.assertEqual(item["target_key_value_relation_counts"]["different_value"], 1)
        self.assertEqual(item["skill_name_value_relation_counts"]["same_value"], 2)
        self.assertEqual(item["skill_id_value_relation_counts"]["same_value"], 1)
        self.assertEqual(item["skill_id_value_relation_counts"]["different_value"], 1)
        self.assertEqual(item["skill_cost_value_relation_counts"]["same_value"], 2)
        self.assertEqual(item["skill_cost_value_relation_counts"]["different_value"], 0)
        self.assertEqual(item["uniquely_linked_embedded_signal_state_counts"], {
            "boolean_false": 1, "boolean_true": 1,
        })
        self.assertEqual(item["uniquely_linked_embedded_vs_standalone_signal_state_pairs"], [
            {"embedded_state": "boolean_false", "standalone_state": "missing",
             "embedded_event_occurrences": 1},
            {"embedded_state": "boolean_true", "standalone_state": "boolean_true",
             "embedded_event_occurrences": 1},
        ])

        encoded = json.dumps(report, sort_keys=True)
        markdown = render_markdown({
            **report,
            "source": {
                "workflow_run_id": 0,
                "source_archive_sha256": "synthetic",
                "manifest_sha256": "synthetic",
            },
        })
        for forbidden in (
            "private-target-poison-match", "private-actor-", "private-target-",
            "Fireball", "Private Unlisted Skill", "701", "702", "999",
        ):
            self.assertNotIn(forbidden, encoded)
            self.assertNotIn(forbidden, markdown)
        self.assertIn("catalog_skill_001", encoded)
        self.assertIn("unrecognized_string", markdown)
        self.assertFalse(report["scope"]["skill_names_or_ids_emitted"])
        self.assertTrue(report["scope"]["target_poisoned_canonical_skill_codes_from_allowlist_emitted"])
        self.assertFalse(report["scope"]["canonical_skill_names_emitted"])
        self.assertFalse(report["scope"]["skill_ids_emitted"])
        self.assertFalse(report["scope"]["skill_cost_values_emitted"])
        self.assertTrue(report["scope"]["target_poisoned_context_is_structural_only"])

    def test_rejects_uncontrolled_catalog_alias(self) -> None:
        with self.assertRaisesRegex(RawLinkedMechanicsError, "catalog code"):
            summarize_raw_linked_mechanics(
                [],
                [],
                expected_raw_rows=0,
                expected_log_rows=0,
                canonical_skill_aliases={"Private Skill": "Private Skill"},
            )


if __name__ == "__main__":
    unittest.main()
