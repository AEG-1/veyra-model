from __future__ import annotations

import json
import unittest

from scripts.historical_pvp_corpus.summarize_raw_linked_mechanics import (
    RawLinkedMechanicsError,
    render_markdown,
    summarize_raw_linked_mechanics,
)


class RawLinkedMechanicsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.raw = [
            {
                "d": {
                    "matchId": "private-match-a",
                    "state": {
                        "new_logs": [
                            {
                                "id": 101,
                                "details": {
                                    "kind": "passive",
                                    "actor": {"key": "private-raw-actor", "side": "ally"},
                                    "target": {"key": "private-raw-target", "side": "enemy"},
                                    "skill": {"name": "Private Skill", "id": 987654321},
                                    "formula": {
                                        "power23_proc_bonus": 0.25,
                                        "tick_damage_preview": 123456789,
                                    },
                                },
                            },
                            # Same candidate ID: this is another embedded occurrence,
                            # not evidence of a second standalone event.
                            {
                                "id": 101,
                                "details": {
                                    "kind": "passive",
                                    "actor": {"key": "private-raw-actor", "side": "ally"},
                                    "target": {"key": "private-raw-target", "side": "enemy"},
                                    "skill": {"name": "Private Skill", "id": 987654321},
                                    "formula": {"tick_damage_preview": 987654321},
                                },
                            },
                            {
                                "id": 102,
                                "details": {
                                    "kind": "status",
                                    "actor": {"key": "private-status-actor"},
                                    "formula": {"raw_tick_damage": 8, "turns_left": None},
                                },
                            },
                            {
                                "id": 103,
                                "details": {
                                    "kind": "attack",
                                    "actor": {"key": "private-ambiguous-actor"},
                                    "target": {"key": "private-ambiguous-target"},
                                    "formula": {"free_token_proc": False},
                                },
                            },
                            {
                                "id": 104,
                                "details": {
                                    "kind": "attack",
                                    "actor": {"key": "private-unmatched-actor"},
                                    "target": {"key": "private-unmatched-target"},
                                    "formula": {"target_poisoned_before_exchange": True},
                                },
                            },
                            {
                                "id": "105",
                                "details": {
                                    "kind": "attack",
                                    "actor": {"key": "private-typed-actor"},
                                    "formula": {"poisoner_instinct_chance": 0.5},
                                },
                            },
                        ]
                    },
                }
            },
            {
                "d": {
                    "state": {
                        "new_logs": [
                            {
                                "id": 106,
                                "details": {
                                    "kind": "heal",
                                    "formula": {"poison_healing_reduction_active": 0.5},
                                },
                            },
                            {"details": {"kind": "status", "formula": {"raw_tick_damage": 77}}},
                        ]
                    }
                }
            },
        ]
        self.logs = [
            {
                "d": {
                    "matchId": "private-match-a",
                    "logId": 101,
                    "id": 9001,
                    "kind": "passive",
                    "details": {
                        "kind": "passive",
                        "actor": {"key": "private-log-actor", "side": "ally"},
                        "target": {"key": "private-log-target", "side": "enemy"},
                        "skill": {"name": "Private Log Skill", "id": 123456},
                        "formula": {
                            "power23_proc_bonus": 0.2,
                        },
                    },
                }
            },
            {
                "d": {
                    "matchId": "private-match-a",
                    "logId": 102,
                    "id": 9002,
                    "kind": "status",
                    "details": {
                        "kind": "status",
                        "actor": {"key": "private-log-status-actor"},
                        "formula": {"raw_tick_damage": 9},
                    },
                }
            },
            # A duplicate standalone log makes candidate 103 ambiguous and excluded.
            {
                "d": {
                    "matchId": "private-match-a",
                    "logId": 103,
                    "kind": "attack",
                    "details": {"kind": "attack", "formula": {"free_token_proc": True}},
                }
            },
            {
                "d": {
                    "matchId": "private-match-a",
                    "logId": 103,
                    "kind": "attack",
                    "details": {"kind": "attack", "formula": {"free_token_proc": True}},
                }
            },
            # Numeric 105 must not match the raw string ID "105".
            {
                "d": {
                    "matchId": "private-match-a",
                    "logId": 105,
                    "kind": "attack",
                    "details": {"kind": "attack", "formula": {"poisoner_instinct_chance": 0.5}},
                }
            },
        ]

    def test_signal_specific_context_is_joined_only_for_unique_typed_same_match_pairs(self) -> None:
        report = summarize_raw_linked_mechanics(
            self.raw,
            self.logs,
            expected_raw_rows=2,
            expected_log_rows=5,
        )
        self.assertEqual(report["schema"], "veyra.historical_pvp_raw_linked_mechanics.v5")
        denominator = report["denominators"]
        self.assertEqual(denominator["raw_nested_event_items"], 8)
        self.assertEqual(denominator["raw_nested_event_objects"], 8)
        self.assertEqual(denominator["raw_nested_event_objects_with_valid_typed_same_match_candidate"], 6)
        self.assertEqual(denominator["raw_nested_event_objects_without_valid_id"], 1)
        self.assertEqual(denominator["raw_nested_event_objects_with_valid_id_but_without_valid_match_id"], 1)
        self.assertEqual(denominator["distinct_typed_same_match_candidate_pairs"], 5)
        self.assertEqual(denominator["candidate_pairs_by_join_outcome"], {
            "no_log_row": 2,
            "one_log_row": 2,
            "ambiguous_multiple_log_rows": 1,
        })
        self.assertEqual(denominator["embedded_event_occurrences_by_join_outcome"], {
            "no_log_row": 2,
            "one_log_row": 3,
            "ambiguous_multiple_log_rows": 1,
        })
        self.assertEqual(denominator["uniquely_linked_candidate_pairs"], 2)
        self.assertEqual(denominator["uniquely_linked_embedded_event_occurrences"], 3)

        power = report["signals"]["power23_proc_bonus"]
        self.assertEqual(power["linked_candidate_pairs_total"], 2)
        self.assertEqual(power["candidate_pairs_with_either_signal_path_present"], 1)
        self.assertEqual(power["linked_embedded_event_occurrences"], 3)
        self.assertEqual(power["signal_path_presence_pattern_counts"], {
            "both_present": 1,
            "embedded_only": 0,
            "standalone_only": 1,
            "neither_present": 1,
        })
        self.assertEqual(power["embedded_signal_source_state_counts"]["number_positive"], 1)
        self.assertEqual(power["embedded_signal_source_state_counts"]["missing"], 2)
        self.assertEqual(
            power["standalone_signal_source_state_counts_repeated_per_embedded_candidate_occurrence"]["number_positive"],
            2,
        )
        self.assertEqual(sum(
            row["embedded_event_occurrences"] for row in power["context_signatures"]
        ), 2)
        self.assertEqual(sum(
            row["candidate_pair_signature_memberships"] for row in power["context_signatures"]
        ), 2)
        self.assertEqual(
            power["context_signatures"][0]["embedded_actor_key_state"],
            "nonempty_string",
        )
        self.assertEqual(
            power["actor_target_key_value_relation_counts"]["actor"]["different_value"],
            2,
        )
        self.assertEqual(
            power["actor_target_key_value_relation_counts"]["target"]["different_value"],
            2,
        )
        self.assertEqual(
            power["context_signatures"][0]["actor_key_value_relation"],
            "different_value",
        )

        tick = report["signals"]["raw_tick_damage"]
        self.assertEqual(tick["signal_path_presence_pattern_counts"]["both_present"], 1)
        tick_context = tick["context_signatures"][0]
        self.assertEqual(tick_context["embedded_event_kind"], "status")
        self.assertEqual(tick_context["embedded_target_shape"], "absent")
        self.assertEqual(tick_context["embedded_target_key_state"], "parent_missing")

        owner_turn = report["signals"]["turns_left"]
        self.assertEqual(owner_turn["embedded_signal_source_state_counts"]["null"], 1)
        self.assertEqual(owner_turn["signal_path_presence_pattern_counts"]["embedded_only"], 1)

        # Fields on ambiguous, missing and typed-ID-mismatched candidates never
        # leak into linked signal counts.
        self.assertEqual(report["signals"]["free_token_proc"]["candidate_pairs_with_either_signal_path_present"], 0)
        self.assertEqual(report["signals"]["target_poisoned_before_exchange"]["candidate_pairs_with_either_signal_path_present"], 0)
        self.assertEqual(report["signals"]["poisoner_instinct_chance"]["candidate_pairs_with_either_signal_path_present"], 0)
        self.assertFalse(report["scope"]["candidate_link_proves_event_identity"])
        self.assertFalse(report["scope"]["candidate_link_proves_chronology_or_turn_order"])

    def test_skill_descriptor_values_are_compared_as_typed_aggregates_only(self) -> None:
        raw = [{"d": {"matchId": "skill-relation-match", "state": {"new_logs": [
            {"id": 1, "details": {"kind": "passive", "skill": {"name": "shared-skill-name", "id": 101, "cost": 3}, "formula": {"power23_proc_bonus": 0.1}}},
            {"id": 2, "details": {"kind": "status", "skill": {"name": "embedded-skill-name", "id": 202, "cost": 0}, "formula": {"raw_tick_damage": 12}}},
            {"id": 3, "details": {"kind": "attack", "skill": {"name": "embedded-only-skill", "id": 303, "cost": 4}, "formula": {"free_token_proc": False}}},
            {"id": 4, "details": {"kind": "attack", "formula": {"free_token_proc": False}}},
            {"id": 5, "details": {"kind": "passive", "formula": {"tick_damage_preview": 5}}},
            {"id": 6, "details": {"kind": "status", "skill": {"name": 404, "id": "embedded-id-type", "cost": "5"}, "formula": {"raw_tick_damage": 9}}},
            {"id": 7, "details": {"kind": "status", "formula": {"raw_tick_damage": 1}}},
            {"id": 8, "details": {"kind": "status", "skill": {"name": "505"}, "formula": {"raw_tick_damage": 2}}},
        ]}}}]
        logs = [{"d": {"matchId": "skill-relation-match", "logId": 1, "kind": "passive", "details": {"kind": "passive", "skill": {"name": "shared-skill-name", "id": 101, "cost": 3}, "formula": {"power23_proc_bonus": 0.1}}}},
            {"d": {"matchId": "skill-relation-match", "logId": 2, "kind": "status", "details": {"kind": "status", "skill": {"name": "different-skill-name", "id": 203, "cost": 1}, "formula": {"raw_tick_damage": 12}}}},
            {"d": {"matchId": "skill-relation-match", "logId": 3, "kind": "attack", "details": {"kind": "attack", "formula": {"free_token_proc": False}}}},
            {"d": {"matchId": "skill-relation-match", "logId": 4, "kind": "attack", "details": {"kind": "attack", "skill": {"name": "standalone-only-skill", "id": 404, "cost": 2}, "formula": {"free_token_proc": False}}}},
            {"d": {"matchId": "skill-relation-match", "logId": 5, "kind": "passive", "details": {"kind": "passive", "formula": {"tick_damage_preview": 5}}}},
            {"d": {"matchId": "skill-relation-match", "logId": 6, "kind": "status", "details": {"kind": "status", "skill": {"name": 404, "id": 404, "cost": 5}, "formula": {"raw_tick_damage": 9}}}},
            {"d": {"matchId": "skill-relation-match", "logId": 7, "kind": "status", "details": {"kind": "status", "formula": {"raw_tick_damage": 1}}}},
            {"d": {"matchId": "skill-relation-match", "logId": 8, "kind": "status", "details": {"kind": "status", "skill": {"name": 505}, "formula": {"raw_tick_damage": 2}}}},
        ]
        report = summarize_raw_linked_mechanics(raw, logs, expected_raw_rows=1, expected_log_rows=8)
        name = report["signals"]["raw_tick_damage"]["skill_descriptor_value_relation_counts"]["name"]
        skill_id = report["signals"]["raw_tick_damage"]["skill_descriptor_value_relation_counts"]["id"]
        cost = report["signals"]["raw_tick_damage"]["skill_descriptor_value_relation_counts"]["cost"]
        self.assertEqual(name["different_value"], 1)
        self.assertEqual(name["type_mismatch"], 1)
        self.assertEqual(name["both_unavailable"], 1)
        self.assertEqual(skill_id["different_value"], 1)
        self.assertEqual(skill_id["type_mismatch"], 1)
        self.assertEqual(skill_id["both_unavailable"], 2)
        raw_tick_signature = report["signals"]["raw_tick_damage"]["context_signatures"]
        mismatch_signature = next(row for row in raw_tick_signature
                                  if row["skill_id_value_relation"] == "type_mismatch")
        self.assertEqual(mismatch_signature["skill_name_value_relation"], "same_value")
        self.assertEqual(mismatch_signature["skill_cost_value_relation"], "type_mismatch")
        self.assertEqual(cost["different_value"], 1)
        self.assertEqual(cost["type_mismatch"], 1)
        self.assertEqual(cost["both_unavailable"], 2)
        token = report["signals"]["free_token_proc"]["skill_descriptor_value_relation_counts"]
        self.assertEqual(token["name"]["standalone_unavailable"], 1)
        self.assertEqual(token["name"]["embedded_unavailable"], 1)
        for descriptor, relation_counts in (("name", name), ("id", skill_id), ("cost", cost)):
            self.assertEqual(sum(relation_counts.values()), 4)
            self.assertEqual(set(relation_counts), {
                "same_value", "different_value", "type_mismatch",
                "both_unavailable", "embedded_unavailable", "standalone_unavailable",
            })
        self.assertFalse(report["scope"]["skill_descriptor_values_emitted"])
        self.assertTrue(report["scope"]["skill_descriptor_value_relation_categories_emitted"])
        self.assertFalse(report["scope"]["skill_descriptor_relation_establishes_skill_identity_or_cost_semantics"])
        emitted = json.dumps(report, sort_keys=True)
        markdown_report = {
            **report,
            "source": {"workflow_run_id": 0, "source_archive_sha256": "synthetic", "manifest_sha256": "synthetic"},
        }
        markdown = render_markdown(markdown_report)
        for forbidden in ("shared-skill-name", "embedded-skill-name", "different-skill-name", "embedded-only-skill", "standalone-only-skill", "embedded-id-type"):
            self.assertNotIn(forbidden, emitted)
            self.assertNotIn(forbidden, markdown)
        self.assertIn("Skill descriptor value relations", markdown)
        self.assertIn("same_value", markdown)
        self.assertIn("type_mismatch", markdown)

    def test_actor_target_key_values_are_compared_as_typed_aggregates_only(self) -> None:
        raw = [{
            "d": {
                "matchId": "relation-match",
                "state": {
                    "new_logs": [
                        {
                            "id": 1,
                            "details": {
                                "kind": "passive",
                                "actor": {"key": "shared-actor"},
                                "target": {"key": "shared-target"},
                                "formula": {"power23_proc_bonus": 0.1},
                            },
                        },
                        {
                            "id": 2,
                            "details": {
                                "kind": "status",
                                "actor": {"key": 7},
                                "target": {"key": "raw-target"},
                                "formula": {"raw_tick_damage": 12},
                            },
                        },
                        {
                            "id": 3,
                            "details": {
                                "kind": "attack",
                                "target": {"key": "embedded-target"},
                                "formula": {"free_token_proc": False},
                            },
                        },
                    ],
                },
            },
        }]
        logs = [
            {
                "d": {
                    "matchId": "relation-match",
                    "logId": 1,
                    "kind": "passive",
                    "details": {
                        "kind": "passive",
                        "actor": {"key": "shared-actor"},
                        "target": {"key": "shared-target"},
                        "formula": {"power23_proc_bonus": 0.1},
                    },
                },
            },
            {
                "d": {
                    "matchId": "relation-match",
                    "logId": 2,
                    "kind": "status",
                    "details": {
                        "kind": "status",
                        "actor": {"key": "7"},
                        "target": {"key": 9},
                        "formula": {"raw_tick_damage": 12},
                    },
                },
            },
            {
                "d": {
                    "matchId": "relation-match",
                    "logId": 3,
                    "kind": "attack",
                    "details": {
                        "kind": "attack",
                        "actor": {"key": "standalone-actor"},
                        "formula": {"free_token_proc": False},
                    },
                },
            },
        ]
        report = summarize_raw_linked_mechanics(
            raw, logs, expected_raw_rows=1, expected_log_rows=3
        )
        power = report["signals"]["power23_proc_bonus"]["actor_target_key_value_relation_counts"]
        self.assertEqual(power["actor"]["same_value"], 1)
        self.assertEqual(power["target"]["same_value"], 1)

        tick = report["signals"]["raw_tick_damage"]["actor_target_key_value_relation_counts"]
        self.assertEqual(tick["actor"]["type_mismatch"], 1)
        self.assertEqual(tick["target"]["type_mismatch"], 1)

        token = report["signals"]["free_token_proc"]["actor_target_key_value_relation_counts"]
        self.assertEqual(token["actor"]["embedded_unavailable"], 1)
        self.assertEqual(token["target"]["standalone_unavailable"], 1)

        self.assertTrue(report["scope"]["actor_target_key_value_relation_categories_emitted"])
        self.assertFalse(report["scope"]["actor_target_key_values_emitted"])
        self.assertFalse(report["scope"]["actor_target_key_value_relation_establishes_identity"])
        self.assertEqual(
            set(power["actor"]),
            {"same_value", "different_value", "type_mismatch",
             "both_unavailable", "embedded_unavailable", "standalone_unavailable"},
        )
        emitted = json.dumps(report, sort_keys=True)
        markdown_report = {
            **report,
            "source": {
                "workflow_run_id": 0,
                "source_archive_sha256": "synthetic",
                "manifest_sha256": "synthetic",
            },
        }
        markdown = render_markdown(markdown_report)
        for forbidden in ("shared-actor", "shared-target", "raw-target", "standalone-actor"):
            self.assertNotIn(forbidden, emitted)
            self.assertNotIn(forbidden, markdown)
        self.assertIn("same_value", markdown)
        self.assertIn("type_mismatch", markdown)
        self.assertIn("Actor key relation", markdown)
        self.assertIn("Target key relation", markdown)

    def test_identifiers_skill_names_and_formula_values_are_never_emitted(self) -> None:
        report = summarize_raw_linked_mechanics(
            self.raw,
            self.logs,
            expected_raw_rows=2,
            expected_log_rows=5,
        )
        emitted = json.dumps(report, sort_keys=True)
        for forbidden in (
            "private-match-a",
            "private-raw-actor",
            "private-raw-target",
            "private-log-actor",
            "Private Skill",
            "Private Log Skill",
            "987654321",
            "123456789",
            "9001",
            "datetime",
        ):
            self.assertNotIn(forbidden, emitted)
        self.assertFalse(report["scope"]["raw_values_emitted"])
        self.assertFalse(report["scope"]["actor_target_keys_emitted"])
        self.assertFalse(report["scope"]["actor_target_key_values_emitted"])
        self.assertTrue(report["scope"]["actor_target_key_value_relation_categories_emitted"])
        self.assertFalse(report["scope"]["actor_target_key_value_relation_establishes_identity"])
        self.assertFalse(report["scope"]["skill_names_or_ids_emitted"])
        self.assertTrue(report["scope"]["target_poisoned_canonical_skill_codes_from_allowlist_emitted"])
        self.assertFalse(report["scope"]["target_poisoned_raw_skill_names_emitted"])
        self.assertFalse(report["scope"]["canonical_skill_names_emitted"])
        self.assertFalse(report["scope"]["noncanonical_skill_names_emitted"])
        self.assertFalse(report["scope"]["skill_ids_emitted"])
        self.assertFalse(report["scope"]["skill_cost_values_emitted"])


    def test_focused_aegis_and_judgment_seal_evidence_uses_full_typed_rows_and_redacts_values(self):
        raw = [{
            "d": {
                "matchId": "private-focus-match",
                "state": {
                    "new_logs": [
                        {
                            "id": 1,
                            "details": {
                                "kind": "support",
                                "actor": {"key": "private-aegis-actor", "side": "ally"},
                                "skill": {"name": "Aegis Intervention", "id": 61, "cost": 6},
                                "formula": {"duration_full_turns": 2},
                            },
                        },
                        {
                            "id": 2,
                            "details": {
                                "kind": "status",
                                "actor": {"key": "private-seal-actor", "side": "ally"},
                                "target": {"key": "private-seal-target", "side": "enemy"},
                                "skill": {"name": "Judgment Seal", "id": 62, "cost": 3},
                                "formula": {"ready_owner_turn": 1, "turns_left": 1},
                            },
                        },
                    ],
                },
            },
        }]
        logs = [
            {
                "d": {
                    "matchId": "private-focus-match",
                    "logId": 1,
                    "turnNo": 3,
                    "kind": "support",
                    "details": {
                        "kind": "support",
                        "actor": {"key": "private-aegis-actor", "side": "ally"},
                        "skill": {"name": "Aegis Intervention", "id": 61, "cost": 6},
                        "formula": {"duration_full_turns": 2},
                    },
                },
            },
            {
                "d": {
                    "matchId": "private-focus-match",
                    "logId": 2,
                    "turnNo": 4,
                    "kind": "damage",
                    "details": {
                        "kind": "status",
                        "actor": {"key": "private-seal-actor", "side": "ally"},
                        "target": {
                            "key": "private-seal-target",
                            "side": "enemy",
                            "hp_before": 22,
                            "hp_after": 0,
                        },
                        "skill": {"name": "Judgment Seal", "id": 62, "cost": 3},
                        "formula": {"ready_owner_turn": 1, "turns_left": 1},
                    },
                },
            },
            {
                "d": {
                    "matchId": "private-focus-match",
                    "logId": 3,
                    "turnNo": 4,
                    "kind": "support",
                    "details": {
                        "kind": "support",
                        "skill": {"name": "Aegis Intervention", "id": 61, "cost": 6},
                    },
                },
            },
        ]

        report = summarize_raw_linked_mechanics(raw, logs, expected_raw_rows=1, expected_log_rows=3)
        focused = report["focused_skill_evidence"]["by_skill_alias"]
        aegis = focused["aegis_intervention"]
        seal = focused["judgment_seal"]

        self.assertEqual(aegis["standalone_log_rows"], 2)
        self.assertEqual(aegis["standalone_top_level_kind_counts"], {"other_kind": 2})
        self.assertEqual(aegis["standalone_target_object_shape_counts"], {"absent": 2})
        self.assertEqual(aegis["standalone_target_hp_positive_to_zero_rows"], 0)
        self.assertEqual(aegis["embedded_candidate_pairs"], 1)
        self.assertEqual(aegis["embedded_event_occurrences_with_valid_candidate"], 1)
        self.assertEqual(aegis["uniquely_linked_candidate_pairs"], 1)
        self.assertEqual(aegis["uniquely_linked_embedded_event_occurrences"], 1)
        self.assertEqual(aegis["linked_target_key_value_relation_counts"]["both_unavailable"], 1)

        self.assertEqual(seal["standalone_log_rows"], 1)
        self.assertEqual(seal["standalone_target_object_shape_counts"], {"nonempty_object": 1})
        self.assertEqual(seal["standalone_target_key_state_counts"], {"nonempty_string": 1})
        self.assertEqual(seal["standalone_target_hp_positive_to_zero_rows"], 1)
        self.assertEqual(
            seal["standalone_target_hp_before_after_state_pairs"],
            [{"before_state": "number_positive", "after_state": "number_zero", "rows": 1}],
        )
        self.assertEqual(seal["uniquely_linked_embedded_event_occurrences"], 1)
        self.assertEqual(seal["linked_target_key_value_relation_counts"]["same_value"], 1)
        self.assertEqual(seal["linked_skill_name_value_relation_counts"]["same_value"], 1)

        self.assertTrue(report["scope"]["focused_skill_filter_is_exact_name_only"])
        self.assertFalse(report["scope"]["focused_skill_names_emitted"])
        self.assertFalse(report["scope"]["focused_skill_ids_emitted"])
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
            "private-focus-match", "private-aegis-actor", "private-seal-actor",
            "private-seal-target", "Aegis Intervention", "Judgment Seal",
            "61", "62", "22",
        ):
            self.assertNotIn(forbidden, encoded)
            self.assertNotIn(forbidden, markdown)
        self.assertIn("aegis_intervention", markdown)
        self.assertIn("judgment_seal", markdown)
        self.assertIn("Focused named-skill source evidence", markdown)

    def test_focused_skill_actor_target_side_relations_are_paired_and_privacy_safe(self):
        raw_events = []
        logs = []
        side_cases = (
            ("same", {"key": "private-actor-same", "side": "ally"},
             {"key": "private-target-same", "side": "ally"}),
            ("opposing", {"key": "private-actor-opposing", "side": "ally"},
             {"key": "private-target-opposing", "side": "enemy"}),
            ("missing", {"key": "private-actor-missing", "side": "ally"}, None),
            ("invalid", {"key": "private-actor-invalid", "side": "spectator"},
             {"key": "private-target-invalid", "side": "enemy"}),
        )
        focused_skills = (
            ("Aegis Intervention", "aegis_intervention", "support", 61),
            ("Judgment Seal", "judgment_seal", "attack", 62),
        )
        next_id = 1
        for skill_name, _alias, event_kind, skill_id in focused_skills:
            for _case, actor, target in side_cases:
                details = {
                    "kind": event_kind,
                    "actor": dict(actor),
                    "skill": {"name": skill_name, "id": skill_id, "cost": 3},
                }
                if target is not None:
                    details["target"] = dict(target)
                raw_events.append({"id": next_id, "details": details})
                logs.append({
                    "d": {
                        "matchId": "private-side-relation-match",
                        "logId": next_id,
                        "kind": event_kind,
                        "details": {
                            **details,
                            "actor": dict(actor),
                            **({"target": dict(target)} if target is not None else {}),
                            "skill": {"name": skill_name, "id": skill_id, "cost": 3},
                        },
                    },
                })
                next_id += 1

        raw = [{
            "d": {
                "matchId": "private-side-relation-match",
                "state": {"new_logs": raw_events},
            },
        }]
        report = summarize_raw_linked_mechanics(
            raw, logs, expected_raw_rows=1, expected_log_rows=len(logs)
        )
        focused = report["focused_skill_evidence"]["by_skill_alias"]
        expected = {
            "same_side": 1,
            "opposing_side": 1,
            "missing_or_unknown": 1,
            "invalid_or_mixed": 1,
        }

        for alias in ("aegis_intervention", "judgment_seal"):
            item = focused[alias]
            self.assertEqual(item["standalone_actor_target_side_relation_counts"], expected)
            self.assertEqual(item["linked_embedded_actor_target_side_relation_counts"], expected)
            self.assertEqual(item["linked_standalone_actor_target_side_relation_counts"], expected)
            self.assertEqual(
                {
                    (row["embedded_relation"], row["standalone_relation"]):
                    row["embedded_event_occurrences"]
                    for row in item["linked_actor_target_side_relation_pairs"]
                },
                {
                    ("same_side", "same_side"): 1,
                    ("opposing_side", "opposing_side"): 1,
                    ("missing_or_unknown", "missing_or_unknown"): 1,
                    ("invalid_or_mixed", "invalid_or_mixed"): 1,
                },
            )

        self.assertTrue(report["scope"]["focused_actor_target_side_relation_categories_emitted"])
        self.assertFalse(
            report["scope"]["focused_actor_target_side_relation_establishes_actor_identity_or_target_authorization"]
        )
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
            "private-side-relation-match", "private-actor-", "private-target-",
            "Aegis Intervention", "Judgment Seal", "spectator",
        ):
            self.assertNotIn(forbidden, encoded)
            self.assertNotIn(forbidden, markdown)
        for relation in ("same_side", "opposing_side", "missing_or_unknown", "invalid_or_mixed"):
            self.assertIn(relation, markdown)

    def test_target_poisoned_attack_context_links_canonical_skill_identity_without_emitting_raw_values(self) -> None:
        raw = [{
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
                            "id": 205,
                            "details": {
                                "kind": "attack",
                                "actor": {"key": "private-actor-five", "side": "ally"},
                                "target": {"key": "private-target-five", "side": "enemy"},
                                "skill": {"name": 803, "id": 703, "cost": 11},
                                "formula": {"target_poisoned_before_exchange": None},
                            },
                        },
                    ],
                },
            },
        }]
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
            # No standalone row for raw candidate 203.
            {
                "d": {
                    "matchId": "private-target-poison-match",
                    "logId": 204,
                    "kind": "attack",
                    "details": {"kind": "attack", "formula": {}},
                },
            },
            # A second row for candidate 204 makes this pair ambiguous.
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
            expected_raw_rows=1,
            expected_log_rows=4,
            canonical_skill_aliases={"Fireball": "catalog_skill_001"},
        )
        item = report["target_poisoned_attack_context"]
        self.assertEqual(item["canonical_skill_code_scheme"], "sorted_skill_book_names_catalog_skill_NNN")
        self.assertEqual(item["canonical_skill_code_count"], 1)
        self.assertEqual(item["raw_attack_event_occurrences_with_signal"], 5)
        self.assertEqual(item["raw_attack_event_occurrences_with_valid_typed_same_match_candidate"], 5)
        self.assertEqual(item["raw_signal_source_state_counts"], {
            "boolean_false": 1,
            "boolean_true": 3,
            "null": 1,
        })
        self.assertEqual(item["candidate_pairs_by_join_outcome"], {
            "no_log_row": 2,
            "one_log_row": 2,
            "ambiguous_multiple_log_rows": 1,
        })
        self.assertEqual(item["embedded_event_occurrences_by_join_outcome"], {
            "no_log_row": 2,
            "one_log_row": 2,
            "ambiguous_multiple_log_rows": 1,
        })
        self.assertEqual(item["uniquely_linked_embedded_event_occurrences"], 2)
        self.assertEqual(item["raw_canonical_skill_code_counts"], {
            "catalog_skill_001": 3,
            "non_string": 1,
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
        self.assertEqual(item["skill_cost_value_relation_counts"]["same_value"], 1)
        self.assertEqual(item["skill_cost_value_relation_counts"]["different_value"], 1)
        self.assertEqual(item["uniquely_linked_embedded_signal_state_counts"], {
            "boolean_false": 1,
            "boolean_true": 1,
        })
        self.assertEqual(item["uniquely_linked_embedded_vs_standalone_signal_state_pairs"], [
            {"embedded_state": "boolean_false", "standalone_state": "missing",
             "embedded_event_occurrences": 1},
            {"embedded_state": "boolean_true", "standalone_state": "boolean_true",
             "embedded_event_occurrences": 1},
        ])
        self.assertEqual(item["embedded_actor_target_side_relation_counts"], {"opposing_side": 2})
        self.assertEqual(item["standalone_actor_target_side_relation_counts"], {"opposing_side": 2})
        self.assertEqual(item["context_signature_count"], 2)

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
            "Private Unlisted Skill", "701", "702", "999",
        ):
            self.assertNotIn(forbidden, encoded)
            self.assertNotIn(forbidden, markdown)
        self.assertNotIn("Fireball", encoded)
        self.assertNotIn("Fireball", markdown)
        self.assertIn("catalog_skill_001", encoded)
        self.assertIn("catalog_skill_001", markdown)
        self.assertIn("unrecognized_string", markdown)
        self.assertTrue(report["scope"]["target_poisoned_context_is_structural_only"])
        self.assertFalse(report["scope"]["noncanonical_skill_names_emitted"])

        with self.assertRaisesRegex(RawLinkedMechanicsError, "invalid or duplicate catalog code"):
            summarize_raw_linked_mechanics(
                self.raw, self.logs, expected_raw_rows=2, expected_log_rows=5,
                canonical_skill_aliases={
                    "Fireball": "catalog_skill_001",
                    "Heal": "catalog_skill_001",
                },
            )

    def test_bad_expected_denominator_fails_closed(self) -> None:
        with self.assertRaisesRegex(RawLinkedMechanicsError, "raw row denominator"):
            summarize_raw_linked_mechanics(
                self.raw,
                self.logs,
                expected_raw_rows=3,
                expected_log_rows=5,
            )

    def test_context_signature_limit_fails_closed(self) -> None:
        rows = [
            {
                "d": {
                    "matchId": "m",
                    "state": {
                        "new_logs": [
                            {"id": 1, "details": {"kind": "attack", "formula": {"raw_tick_damage": 1}}},
                            {"id": 2, "details": {"kind": "status", "formula": {"raw_tick_damage": 2}}},
                        ]
                    },
                }
            }
        ]
        logs = [
            {"d": {"matchId": "m", "logId": 1, "kind": "attack", "details": {
                "kind": "attack", "formula": {"raw_tick_damage": 3}
            }}},
            {"d": {"matchId": "m", "logId": 2, "kind": "status", "details": {
                "kind": "status", "formula": {"raw_tick_damage": 4}
            }}},
        ]
        with self.assertRaisesRegex(RawLinkedMechanicsError, "signature"):
            summarize_raw_linked_mechanics(
                rows, logs, expected_raw_rows=1, expected_log_rows=2,
                max_context_signatures_per_signal=1,
            )


if __name__ == "__main__":
    unittest.main()
