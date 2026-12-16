from __future__ import annotations

import json
import unittest

from scripts.historical_pvp_corpus.analyze_pinned_match_logs import (
    aggregate_match_log_records,
    delta_bucket,
    event_kind_category,
    exact_integer,
    value_state,
    render_markdown,
    AnalysisError,
    EXPECTED_ARCHIVE_SHA256,
)
from scripts.historical_pvp_corpus.verify_lineage import PINNED_ARCHIVE_SHA256
from scripts.historical_pvp_corpus.summarize_counter_splash_cooccurrence import (
    CounterSplashCooccurrenceError,
    FORMULA_FIELDS,
    render_markdown as render_counter_splash_markdown,
    summarize_raw_snapshots,
    summarize_standalone_logs,
)
from scripts.historical_pvp_corpus.summarize_raw_misc_schema import _MALFORMED_JSON_VALUE


class MatchLogAnalysisTests(unittest.TestCase):
    def test_analysis_archive_pin_matches_independent_lineage_verifier(self):
        self.assertEqual(len(EXPECTED_ARCHIVE_SHA256), 64)
        self.assertEqual(EXPECTED_ARCHIVE_SHA256, PINNED_ARCHIVE_SHA256)

    def test_match_log_reconciliation_and_sanitized_result(self):
        match_records = [
            {"type": "match_summary", "d": {
                "matchId": "private-match-key-987", "ver": "0.5.3.0",
                "mode": "solo", "ended": True, "logsSeen": 2,
                "lastTurnNo": 4, "logsComplete": True,
                "result": "victory", "winner": "Private Player Name",
            }},
            {"type": "match_summary", "d": {
                "matchId": "another-private-match-key", "ver": "0.5.2.0",
                "mode": "team", "ended": False, "logsSeen": 1,
                "lastTurnNo": 1, "logsComplete": False,
                "result": None, "winner": "Private Player Name",
            }},
        ]
        log_records = [
            {"type": "combat_log", "d": {
                "matchId": "private-match-key-987", "logId": 10, "turnNo": 3,
                "kind": "damage",
                "details": {
                    "kind": "effect_apply",
                    "actor": {"name": "Private Player Name", "hp_before": 120, "hp_after": 100},
                    "target": {"name": "Another Private Name", "hp_before": 90, "hp_after": 0},
                    "formula": {"effect": {"privateEffectId": "secret-123"}, "raw_heal": 0},
                },
                "derived": {"aHpBefore": 120, "aHpAfter": 100, "tHpBefore": 90, "tHpAfter": 0, "dealt": 90, "blocked": 0},
            }},
            {"type": "combat_log", "d": {
                "matchId": "private-match-key-987", "logId": 11, "turnNo": 4,
                "kind": "effect_tick",
                "details": {
                    "kind": "effect_tick",
                    "actor": {"name": "Private Player Name", "hp_before": 100, "hp_after": 100},
                    "target": {"name": "Another Private Name", "hp_before": 100, "hp_after": 75},
                    "formula": {"effect": {"privateEffectId": "secret-123"}, "actual_healed": 0},
                },
                "derived": {"aHpBefore": 100, "aHpAfter": 100, "tHpBefore": 100, "tHpAfter": 75, "dealt": 25, "blocked": 5},
            }},
            {"type": "combat_log", "d": {
                "matchId": "orphan-private-match", "logId": 2, "turnNo": 1,
                "kind": "player@example.invalid",
                "details": {"kind": "player@example.invalid"},
            }},
        ]

        result = aggregate_match_log_records(match_records, log_records)
        encoded = json.dumps(result, sort_keys=True)

        self.assertEqual(result["counts"]["match_summary_rows"], 2)
        self.assertEqual(result["counts"]["combat_log_rows"], 3)
        self.assertEqual(result["counts"]["match_ids_present_in_both_families"], 1)
        self.assertEqual(result["counts"]["log_match_ids_without_summary"], 1)
        self.assertEqual(result["counts"]["summaries_without_logs"], 1)
        self.assertEqual(
            result["match_cohorts"]["0.5.2.0|team"]["result_null"], 1
        )
        self.assertEqual(
            result["match_cohorts"]["0.5.3.0|solo"]["result_nonempty_string"], 1
        )
        self.assertEqual(
            result["match_cohorts"]["0.5.2.0|team"]["ended_at_missing"], 1
        )
        self.assertEqual(
            result["match_cohorts"]["0.5.3.0|solo"]["winner_nonempty_string"], 1
        )
        self.assertNotIn("victory", encoded)
        self.assertEqual(result["per_match_reconciliation"]["logs_seen_vs_actual_log_rows"]["equal"], 1)
        self.assertEqual(result["per_match_reconciliation"]["logs_seen_vs_actual_log_rows"]["actual_fewer_than_logsSeen"], 1)
        self.assertEqual(result["event_kind_categories"]["top_level_d_kind"]["damage"], 1)
        self.assertEqual(result["event_kind_categories"]["top_level_d_kind"]["effect_tick"], 1)
        self.assertEqual(result["event_kind_categories"]["top_level_d_kind"]["other_redacted"], 1)
        self.assertEqual(result["effect_lifecycle_cooccurrence"]["matches_with_both_apply_and_tick"], 1)
        self.assertEqual(result["numeric_state_transitions"]["details_target_hp"]["decreased_10_to_99"], 2)
        self.assertNotIn("private-match-key-987", encoded)
        self.assertNotIn("another-private-match-key", encoded)
        self.assertNotIn("orphan-private-match", encoded)
        self.assertNotIn("Private Player Name", encoded)
        self.assertNotIn("Another Private Name", encoded)
        self.assertNotIn("secret-123", encoded)
        self.assertNotIn("player@example.invalid", encoded)
        self.assertFalse(result["scope"]["raw_values_emitted"])
        self.assertFalse(result["scope"]["phase2_acceptance"])
        self.assertFalse(result["scope"]["public_release_authorization"])


    def test_death_event_target_hp_evidence_is_same_row_aggregate_only(self):
        match_records = [
            {"d": {
                "matchId": "private-death-match-001",
                "ver": "0.5.3.0",
                "mode": "solo",
                "ended": True,
                "winner": "Private Winner Name",
                "result": "Private Victory Text",
            }},
        ]
        log_records = [
            {
                "d": {
                    "matchId": "private-death-match-001",
                    "logId": 7,
                    "turnNo": 3,
                    "kind": "death",
                    "details": {
                        "kind": "death",
                        "actor": {"key": "private-actor-key", "name": "Private Actor"},
                        "target": {
                            "key": "private-target-key",
                            "name": "Private Target",
                            "hp_before": 90,
                            "hp_after": 0,
                        },
                        "formula": {"effect": {"id": "private-effect-id"}},
                    },
                }
            },
            {
                "d": {
                    "matchId": "private-death-match-001",
                    "kind": "damage",
                    "details": {
                        "kind": "death",
                        "actor": {"name": "Private Actor"},
                    },
                }
            },
            {
                "d": {
                    "matchId": "orphan-private-death-match",
                    "logId": 8,
                    "turnNo": 4,
                    "kind": "death",
                    "details": {
                        "target": {"hp_before": 11, "hp_after": 0},
                    },
                }
            },
            {
                "d": {
                    "matchId": "private-death-match-001",
                    "kind": "damage",
                    "details": {
                        "target": {"hp_before": 5, "hp_after": 0},
                    },
                }
            },
        ]

        result = aggregate_match_log_records(match_records, log_records)
        evidence = result["death_event_hp_evidence"]
        rows = evidence["row_counts"]
        encoded = json.dumps(result, sort_keys=True)

        self.assertEqual(evidence["log_row_denominator"], 4)
        self.assertEqual(rows["top_level_death_rows"], 2)
        self.assertEqual(rows["detail_death_rows"], 2)
        self.assertEqual(rows["any_death_kind_rows"], 3)
        self.assertEqual(rows["target_hp_positive_to_zero_rows"], 3)
        self.assertEqual(rows["detail_death_rows_with_target_hp_positive_to_zero"], 1)
        self.assertEqual(rows["any_death_kind_rows_with_target_hp_positive_to_zero"], 2)
        self.assertEqual(rows["detail_death_rows_with_actor_object"], 2)
        self.assertEqual(rows.get("detail_death_rows_with_target_object", 0), 1)
        self.assertEqual(rows.get("detail_death_rows_with_actor_and_target_objects", 0), 1)
        self.assertEqual(rows.get("detail_death_rows_with_exact_log_id_and_turn", 0), 1)
        self.assertEqual(
            evidence["target_hp_transition_state_counts"]["number_positive_to_number_zero"], 3
        )
        self.assertEqual(
            evidence["summary_matches_with_detail_death"], 1
        )
        self.assertEqual(
            evidence["summary_matches_with_death_and_target_hp_positive_to_zero"], 1
        )
        self.assertEqual(evidence["detail_death_by_ended_field_state"], {"boolean_true": 1})
        self.assertEqual(
            evidence["detail_death_by_winner_field_state"], {"nonempty_string": 1}
        )
        self.assertEqual(
            evidence["detail_death_by_result_field_state"], {"nonempty_string": 1}
        )
        self.assertEqual(evidence["death_event_matches_without_summary"], 1)
        self.assertTrue(evidence["target_hp_transition_states_reconcile_to_log_rows"])

        for private_value in (
            "private-death-match-001",
            "orphan-private-death-match",
            "Private Winner Name",
            "Private Victory Text",
            "Private Actor",
            "Private Target",
            "private-actor-key",
            "private-target-key",
            "private-effect-id",
        ):
            self.assertNotIn(private_value, encoded)
        self.assertFalse(result["scope"]["raw_values_emitted"])
        self.assertFalse(result["scope"]["public_release_authorization"])
        markdown = render_markdown(result)
        self.assertIn("Death-event / target-HP same-row evidence", markdown)
        self.assertIn("not a kill attribution or causal rule", markdown)

    def test_death_cross_tabs_preserve_exact_ended_field_states(self):
        cases = [
            ("ended-missing", None, "missing"),
            ("ended-null", None, "null"),
            ("ended-false", False, "boolean_false"),
            ("ended-zero", 0, "number_zero"),
            ("ended-empty-string", "", "empty_string"),
            ("ended-empty-object", {}, "empty_object"),
        ]
        match_records = []
        log_records = []
        for match_id, ended_value, expected_state in cases:
            match_data = {"matchId": match_id, "ver": "0.5.3.0", "mode": "solo"}
            if expected_state != "missing":
                match_data["ended"] = ended_value
            match_records.append({"d": match_data})
            log_records.append({
                "d": {
                    "matchId": match_id,
                    "kind": "death",
                    "details": {
                        "kind": "death",
                        "target": {"hp_before": 10, "hp_after": 0},
                    },
                },
            })

        evidence = aggregate_match_log_records(match_records, log_records)["death_event_hp_evidence"]
        expected = {state: 1 for _, _, state in cases}
        self.assertEqual(evidence["detail_death_by_ended_field_state"], expected)
        self.assertEqual(
            evidence["death_and_target_hp_positive_to_zero_by_ended_field_state"],
            expected,
        )
        self.assertEqual(
            evidence["detail_death_and_target_hp_positive_to_zero_by_ended_field_state"],
            expected,
        )

    def test_hp_transition_pair_states_preserve_exact_source_value_states(self):
        rows = [
            {"details": {"target": {"hp_before": 5, "hp_after": 0}}},
            {"details": {"target": {"hp_after": None}}},
            {"details": {"target": {"hp_before": False, "hp_after": 0}}},
            {"details": {"target": {"hp_before": None, "hp_after": True}}},
            {"details": {"target": {"hp_before": "", "hp_after": {}}}},
            {"details": {"target": {"hp_before": [], "hp_after": "malformed-value"}}},
            {"details": {"target": {"hp_before": object(), "hp_after": 0}}},
        ]
        log_records = [
            {"d": {"matchId": "hp-state-match", **row}}
            for row in rows
        ]
        evidence = aggregate_match_log_records([], log_records)["death_event_hp_evidence"]
        self.assertEqual(
            evidence["target_hp_transition_state_counts"],
            {
                "number_positive_to_number_zero": 1,
                "missing_to_null": 1,
                "boolean_false_to_number_zero": 1,
                "null_to_boolean_true": 1,
                "empty_string_to_empty_object": 1,
                "empty_array_to_nonempty_string": 1,
                "other_to_number_zero": 1,
            },
        )
        self.assertEqual(evidence["row_counts"]["target_hp_positive_to_zero_rows"], 1)
        self.assertEqual(evidence["log_row_denominator"], len(rows))
        self.assertTrue(evidence["target_hp_transition_states_reconcile_to_log_rows"])

    def test_arbitrary_precision_integers_do_not_overflow_value_or_delta_buckets(self):
        huge = 10 ** 400
        self.assertEqual(value_state(huge), "number_positive")
        self.assertEqual(value_state(-huge), "number_negative")
        self.assertEqual(delta_bucket(0, huge), "increased_1000_plus")
        self.assertEqual(delta_bucket(huge, 0), "decreased_1000_plus")
        self.assertEqual(delta_bucket(huge, huge), "unchanged")
        self.assertEqual(delta_bucket(-huge, huge), "increased_1000_plus")
        self.assertEqual(delta_bucket(10 ** 30, (10 ** 30) + 1), "increased_1_to_9")
        self.assertEqual(delta_bucket((10 ** 28) + 1, 1e28), "decreased_1_to_9")
        self.assertEqual(delta_bucket((10 ** 308) + 1, 1e308), "decreased_1_to_9")

    def test_invalid_match_family_rows_fail_closed_instead_of_being_skipped(self):
        with self.assertRaisesRegex(AnalysisError, "Pinned match row has an invalid data object"):
            aggregate_match_log_records(
                [{"type": "match_summary", "d": None}],
                [],
            )
        with self.assertRaisesRegex(AnalysisError, "Pinned match row has an invalid data object"):
            aggregate_match_log_records(
                [{"type": "match_summary"}],
                [],
            )

    def test_event_kinds_are_only_mapped_to_fixed_allowlist(self):
        self.assertEqual(event_kind_category("Effect-Apply"), "effect_apply")
        self.assertEqual(event_kind_category("effect tick"), "effect_tick")
        self.assertEqual(event_kind_category("customer-name-123"), "other_redacted")
        self.assertEqual(event_kind_category("email@example.invalid"), "other_redacted")
        self.assertEqual(event_kind_category({"kind": "damage"}), "other_redacted")

    def test_counters_and_turns_require_exact_integers(self):
        self.assertEqual(exact_integer(0), 0)
        self.assertEqual(exact_integer(2.0), 2)
        self.assertIsNone(exact_integer(2.5))
        self.assertIsNone(exact_integer(True))
        self.assertIsNone(exact_integer("2"))

        result = aggregate_match_log_records(
            [{"type": "match_summary", "d": {
                "matchId": "fractional-counter-match",
                "ver": "0.5.3.0",
                "mode": "solo",
                "logsSeen": 1.5,
                "lastTurnNo": 2.5,
            }}],
            [{"type": "combat_log", "d": {
                "matchId": "fractional-counter-match",
                "logId": 3.5,
                "turnNo": 2.5,
            }}],
        )
        self.assertEqual(
            result["per_match_reconciliation"]["logs_seen_vs_actual_log_rows"],
            {"missing_or_non_numeric": 1},
        )
        self.assertEqual(
            result["per_match_reconciliation"]["last_turn_no_vs_max_log_turn"],
            {"missing_or_non_numeric": 1},
        )
        self.assertEqual(
            result["per_match_reconciliation"]["log_id_source_order"]["nonincreasing_steps_total"],
            0,
        )

    def test_generic_lifecycle_words_are_not_assumed_to_be_effect_events(self):
        for value in ("apply", "applied", "tick", "expire", "expired", "clear", "cleared"):
            self.assertEqual(event_kind_category(value), "other_redacted")
        self.assertEqual(event_kind_category("effect_apply"), "effect_apply")
        self.assertEqual(event_kind_category("apply_effect"), "effect_apply")
        self.assertEqual(event_kind_category("effect_tick"), "effect_tick")
        self.assertEqual(event_kind_category("effect_expire"), "effect_expire")
        self.assertEqual(event_kind_category("effect_clear"), "effect_clear")

    def test_delta_buckets_never_expose_numeric_values(self):
        self.assertEqual(delta_bucket(100, 90), "decreased_10_to_99")
        self.assertEqual(delta_bucket(10, 10), "unchanged")
        self.assertEqual(delta_bucket(0, 1005), "increased_1000_plus")
        self.assertIsNone(delta_bucket("hidden", 0))


    def test_event_signature_counts_are_distinct_redacted_and_fully_reconciled(self):
        sentinels = (
            "private-unknown-kind-omega",
            "another-private-kind-sentinel",
            "operator@example.invalid",
            "private-detail-signature",
        )
        logs = [
            {"d": {"kind": "Effect-Apply", "details": {"kind": "effect_tick"}}},
            {"d": {"kind": "effect_apply", "details": {"kind": "tick_effect"}}},
            {"d": {"kind": "apply_effect", "details": {"kind": sentinels[3]}}},
            {"d": {"kind": sentinels[0], "details": None}},
            {"d": {"kind": sentinels[0]}},
            {"d": {"kind": sentinels[2], "details": {"kind": None}}},
            {"d": {"details": {"kind": ""}}},
            {"d": {"kind": None, "details": {"kind": 7}}},
            {"d": {"kind": "   ", "details": {}}},
            {"d": {"kind": 17, "details": {"kind": []}}},
            {"d": {"kind": sentinels[1], "details": "not-an-object"}},
        ]

        result = aggregate_match_log_records([], logs)
        coverage = result["event_kind_signature_coverage"]
        top = coverage["top_level_d_kind"]
        detail = coverage["details_kind"]
        shape = coverage["details_field_shape"]

        self.assertEqual(result["schema"], "veyra.historical_pvp_match_log_analysis.v4")
        self.assertEqual(top["denominator"], 11)
        self.assertEqual(top["state_counts"], {
            "empty_string": 1,
            "missing": 1,
            "non_string_or_malformed": 1,
            "nonempty_string": 7,
            "null": 1,
        })
        self.assertEqual(top["category_occurrence_counts"], {
            "effect_apply": 3,
            "other_redacted": 4,
        })
        self.assertEqual(top["distinct_source_tokens_by_category"]["effect_apply"], 3)
        self.assertEqual(top["distinct_source_tokens_by_category"]["other_redacted"], 3)
        self.assertEqual(top["distinct_unknown_source_tokens"], 3)
        self.assertTrue(top["state_counts_reconcile_to_denominator"])
        self.assertTrue(top["category_occurrences_reconcile_to_nonempty_strings"])
        self.assertTrue(top["distinct_token_counts_reconcile"])

        self.assertEqual(shape["denominator"], 11)
        self.assertEqual(shape["shape_counts"], {
            "missing": 1,
            "null": 1,
            "object": 8,
            "other": 1,
        })
        self.assertTrue(shape["shape_counts_reconcile_to_denominator"])

        self.assertEqual(detail["denominator"], 8)
        self.assertEqual(detail["state_counts"], {
            "empty_string": 1,
            "missing": 1,
            "non_string_or_malformed": 2,
            "nonempty_string": 3,
            "null": 1,
        })
        self.assertEqual(detail["category_occurrence_counts"], {
            "effect_tick": 2,
            "other_redacted": 1,
        })
        self.assertEqual(detail["distinct_source_tokens_by_category"]["effect_tick"], 2)
        self.assertEqual(detail["distinct_unknown_source_tokens"], 1)
        self.assertTrue(detail["state_counts_reconcile_to_denominator"])
        self.assertTrue(detail["category_occurrences_reconcile_to_nonempty_strings"])
        self.assertTrue(detail["distinct_token_counts_reconcile"])

        self.assertFalse(coverage["raw_source_tokens_emitted"])
        self.assertFalse(coverage["stable_unsalted_token_hashes_emitted"])
        json_output = json.dumps(result, sort_keys=True)
        markdown_output = render_markdown(result)
        for sentinel in sentinels:
            self.assertNotIn(sentinel, json_output)
            self.assertNotIn(sentinel, markdown_output)




class CounterSplashCooccurrenceTests(unittest.TestCase):
    @staticmethod
    def _presence_map(rows):
        return {
            tuple(row["present_fields"]): row["observations"]
            for row in rows
        }

    def test_standalone_log_same_formula_object_masks_and_value_states_reconcile(self):
        records = [
            {"d": {"details": {"formula": {
                "balanced_damage_base": 987654321,
                "counter_multiplier": 10,
                "splash_damage_base": 876543210,
                "splash_damage_input": 765432109,
                "splash_ratio": 0.1,
                "private_formula_member": "private-value-not-emitted",
            }}}},
            {"d": {"details": {"formula": {
                "balanced_damage_base": 0,
                "counter_multiplier": False,
            }}}},
            {"d": {"details": {"formula": None}}},
            {"d": {"details": {}}},
            {"d": {"details": {"formula": {"splash_ratio": None}}}},
        ]
        report = summarize_standalone_logs(records, expected_rows=5)
        self.assertEqual(report["parent_row_denominator"], 5)
        self.assertEqual(report["observation_denominator"], 5)
        self.assertEqual(report["formula_object_state_counts"], {
            "missing": 1, "null": 1, "object": 3
        })
        self.assertEqual(self._presence_map(report["presence_signature_counts"]), {
            tuple(FORMULA_FIELDS): 1,
            ("balanced_damage_base", "counter_multiplier"): 1,
            (): 2,
            ("splash_ratio",): 1,
        })
        states = report["field_state_counts"]
        self.assertEqual(states["balanced_damage_base"]["state_counts"], {
            "missing": 3, "number_zero": 1, "number_positive_integer": 1
        })
        self.assertEqual(states["counter_multiplier"]["state_counts"], {
            "missing": 3, "number_positive_integer": 1, "boolean_false": 1
        })
        self.assertEqual(states["splash_ratio"]["state_counts"], {
            "missing": 3, "null": 1, "number_positive_fractional": 1
        })
        for field in FORMULA_FIELDS:
            self.assertEqual(sum(states[field]["state_counts"].values()), 5)

        encoded = json.dumps(report, sort_keys=True)
        markdown = render_counter_splash_markdown({
            "source": {
                "workflow_run_id": 47816824681,
                "source_archive_sha256": "a" * 64,
                "parser_manifest_sha256": "b" * 64,
                "skill_book_sha256": "c" * 64,
            },
            "standalone_logs": report,
            "embedded_raw": {
                "snapshot_parent_denominator": 0,
                "nested_event_observation_denominator": 0,
                "event_formula_observations": {
                    "presence_signature_counts": [],
                    "field_state_counts": {},
                    "same_object_context": {
                        "observation_denominator": 0,
                        "context_signature_count": 0,
                        "context_signatures": [],
                    },
                },
            },
            "limitations": ["synthetic fixture only"],
        })
        for sentinel in (
            "987654321", "876543210", "765432109", "private-value-not-emitted"
        ):
            self.assertNotIn(sentinel, encoded)
            self.assertNotIn(sentinel, markdown)

    def test_embedded_raw_event_masks_are_distinct_from_parent_and_event_denominators(self):
        records = [
            {"d": {"state": {"new_logs": [
                {"id": "private-log-id", "details": {"formula": {
                    "balanced_damage_base": 1000001,
                    "counter_multiplier": 9,
                    "splash_damage_base": 1000002,
                    "splash_damage_input": 1000003,
                    "splash_ratio": 0.1,
                }}},
                {"id": "private-log-id-2", "details": {"formula": {"splash_ratio": None}}},
                {"details": {"formula": None}},
                "non_object_event",
            ]}}},
            {"d": {"state": {"new_logs": []}}},
            {"d": {"state": {}}},
        ]
        report = summarize_raw_snapshots(records, expected_rows=3)
        self.assertEqual(report["snapshot_parent_denominator"], 3)
        self.assertEqual(report["new_logs_container_state_counts"], {
            "missing": 1, "empty_array": 1, "nonempty_array": 1
        })
        self.assertEqual(report["parent_snapshots_with_nested_events"], 1)
        self.assertEqual(report["nested_event_observation_denominator"], 4)
        self.assertEqual(report["nested_event_count_per_parent_buckets"], {
            "zero": 2, "two_to_five": 1
        })
        events = report["event_formula_observations"]
        self.assertEqual(events["observation_denominator"], 4)
        self.assertEqual(events["formula_object_state_counts"], {
            "missing": 1, "null": 1, "object": 2
        })
        self.assertEqual(self._presence_map(events["presence_signature_counts"]), {
            tuple(FORMULA_FIELDS): 1,
            ("splash_ratio",): 1,
            (): 2,
        })
        self.assertEqual(report["parent_snapshots_with_at_least_one_formula_object"], 1)
        self.assertEqual(report["parent_snapshots_with_at_least_one_named_field"], 1)
        self.assertEqual(report["parent_snapshots_with_each_named_field"], {
            field: 1 for field in FORMULA_FIELDS
        })
        # Parent signatures are nonexclusive: one snapshot contains three distinct masks.
        self.assertEqual(self._presence_map(report["parent_presence_signature_counts_nonexclusive"]), {
            tuple(FORMULA_FIELDS): 1,
            ("splash_ratio",): 1,
            (): 1,
        })
        encoded = json.dumps(report, sort_keys=True)
        for sentinel in (
            "private-log-id", "private-log-id-2", "1000001", "1000002", "1000003"
        ):
            self.assertNotIn(sentinel, encoded)

    def test_nonfinite_json_number_is_a_separate_malformed_value_state(self):
        report = summarize_standalone_logs([
            {"d": {"details": {"formula": {
                "balanced_damage_base": _MALFORMED_JSON_VALUE,
                "counter_multiplier": 0,
            }}}},
        ], expected_rows=1)
        states = report["field_state_counts"]
        self.assertEqual(states["balanced_damage_base"]["state_counts"], {
            "malformed_nonfinite_number": 1
        })
        self.assertEqual(states["counter_multiplier"]["state_counts"], {
            "number_zero": 1
        })
        self.assertEqual(report["presence_signature_counts"], [{
            "present_fields": ["balanced_damage_base", "counter_multiplier"],
            "observations": 1,
        }])

    def test_repeated_event_mask_counts_once_per_parent_but_each_event_once(self):
        formula = {
            "balanced_damage_base": 10,
            "counter_multiplier": 2,
            "splash_damage_base": 8,
            "splash_damage_input": 3,
            "splash_ratio": 0.1,
        }
        parent = {"d": {"state": {"new_logs": [
            {"details": {"formula": formula}},
            {"details": {"formula": formula}},
            {"details": {"formula": {"splash_ratio": 0.1}}},
        ]}}}
        report = summarize_raw_snapshots([parent], expected_rows=1)
        events = report["event_formula_observations"]
        self.assertEqual(events["observation_denominator"], 3)
        self.assertEqual(self._presence_map(events["presence_signature_counts"]), {
            tuple(FORMULA_FIELDS): 2,
            ("splash_ratio",): 1,
        })
        self.assertEqual(self._presence_map(report["parent_presence_signature_counts_nonexclusive"]), {
            tuple(FORMULA_FIELDS): 1,
            ("splash_ratio",): 1,
        })
        self.assertEqual(report["nested_event_count_per_parent_buckets"], {
            "two_to_five": 1
        })

    def test_formula_presence_is_not_confused_with_null_or_empty_field_values(self):
        report = summarize_standalone_logs([
            {"d": {"details": {"formula": {
                "balanced_damage_base": None,
                "counter_multiplier": "",
                "splash_damage_base": "   ",
                "splash_damage_input": [],
                "splash_ratio": {},
            }}}},
            {"d": {"details": {"formula": {}}}},
        ], expected_rows=2)
        self.assertEqual(self._presence_map(report["presence_signature_counts"]), {
            tuple(FORMULA_FIELDS): 1,
            (): 1,
        })
        states = report["field_state_counts"]
        self.assertEqual(states["balanced_damage_base"]["state_counts"], {"null": 1, "missing": 1})
        self.assertEqual(states["counter_multiplier"]["state_counts"], {"empty_string": 1, "missing": 1})
        self.assertEqual(states["splash_damage_base"]["state_counts"], {"whitespace_only_string": 1, "missing": 1})
        self.assertEqual(states["splash_damage_input"]["state_counts"], {"empty_array": 1, "missing": 1})
        self.assertEqual(states["splash_ratio"]["state_counts"], {"empty_object": 1, "missing": 1})

    def test_inconsistent_denominators_and_non_object_rows_fail_closed(self):
        with self.assertRaisesRegex(CounterSplashCooccurrenceError, "observation count"):
            summarize_standalone_logs([{"d": {"details": {"formula": {}}}}], expected_rows=2)
        with self.assertRaisesRegex(CounterSplashCooccurrenceError, "logs family row"):
            summarize_standalone_logs([None], expected_rows=1)
        with self.assertRaisesRegex(CounterSplashCooccurrenceError, "raw family row"):
            summarize_raw_snapshots([None], expected_rows=1)
        with self.assertRaisesRegex(CounterSplashCooccurrenceError, "raw parent row count"):
            summarize_raw_snapshots([{"d": {"state": {"new_logs": []}}}], expected_rows=2)


    def test_same_object_context_binds_formula_masks_to_fixed_event_and_canonical_skill_buckets(self):
        counter_fields = {
            "balanced_damage_base": 987654321,
            "counter_multiplier": 10,
        }
        splash_fields = {
            "splash_damage_base": 876543210,
            "splash_damage_input": 765432109,
            "splash_ratio": 0.1,
        }
        records = [
            {"d": {"id": "PRIVATE_EVENT_A", "matchId": "PRIVATE_MATCH_A", "kind": "attack",
                   "details": {"kind": "attack",
                               "actor": {"key": "PRIVATE_ACTOR_A", "side": "ally", "name": "PRIVATE_NAME_A"},
                               "target": {"key": "PRIVATE_TARGET_A", "side": "enemy", "name": "PRIVATE_NAME_B"},
                               "skill": {"id": "PRIVATE_SKILL_ID_A", "name": "Mirror Aegis"},
                               "formula": counter_fields}}},
            {"d": {"id": "PRIVATE_EVENT_B", "matchId": "PRIVATE_MATCH_B", "kind": "attack",
                   "details": {"kind": "attack",
                               "actor": {"key": "PRIVATE_ACTOR_B", "side": "ally"},
                               "target": {"key": "PRIVATE_TARGET_B", "side": "enemy"},
                               "skill": {"name": "Fireball"},
                               "formula": splash_fields}}},
            {"d": {"id": "PRIVATE_EVENT_C", "matchId": "PRIVATE_MATCH_C", "kind": "status",
                   "details": {"kind": "passive",
                               "actor": {"key": "PRIVATE_ACTOR_C", "side": "ally"},
                               "target": {"key": "PRIVATE_TARGET_C", "side": "ally"},
                               "skill": {"name": "PRIVATE_UNLISTED_SKILL"},
                               "formula": counter_fields}}},
            {"d": {"id": "PRIVATE_EVENT_D", "matchId": "PRIVATE_MATCH_D", "kind": "attack",
                   "details": {"kind": "attack",
                               "actor": {"key": "PRIVATE_ACTOR_D", "side": "ally"},
                               "target": {"key": "PRIVATE_TARGET_D", "side": "enemy"},
                               "skill": {"name": "Mirror Aegis"},
                               "formula": dict(counter_fields)}}},
        ]
        report = summarize_standalone_logs(records, expected_rows=4)
        context = report["same_object_context"]
        self.assertEqual(context["observation_denominator"], 4)
        self.assertEqual(context["context_signature_count"], 3)

        def context_key(row):
            return (
                tuple(row["present_fields"]),
                row["top_level_event_kind"],
                row["details_event_kind"],
                row["actor_object_shape"],
                row["target_object_shape"],
                row["actor_target_side_relation"],
                row["skill_object_shape"],
                row["canonical_skill_name"],
            )

        observed = {context_key(row): row["observations"] for row in context["context_signatures"]}
        self.assertEqual(observed, {
            (("balanced_damage_base", "counter_multiplier"),
             "attack", "attack", "nonempty_object", "nonempty_object",
             "opposing_sides", "nonempty_object", "Mirror Aegis"): 2,
            (("splash_damage_base", "splash_damage_input", "splash_ratio"),
             "attack", "attack", "nonempty_object", "nonempty_object",
             "opposing_sides", "nonempty_object", "Fireball"): 1,
            (("balanced_damage_base", "counter_multiplier"),
             "status", "passive", "nonempty_object", "nonempty_object",
             "same_side", "nonempty_object", "other_string"): 1,
        }, "same formula/context signatures aggregate without using participant or event identity")

        encoded = json.dumps(report, sort_keys=True)
        markdown = render_counter_splash_markdown({
            "source": {
                "workflow_run_id": 47816824681,
                "source_archive_sha256": "a" * 64,
                "parser_manifest_sha256": "b" * 64,
                "skill_book_sha256": "c" * 64,
            },
            "standalone_logs": report,
            "embedded_raw": {
                "snapshot_parent_denominator": 0,
                "nested_event_observation_denominator": 0,
                "event_formula_observations": {
                    "presence_signature_counts": [],
                    "field_state_counts": {},
                    "same_object_context": {
                        "observation_denominator": 0,
                        "context_signature_count": 0,
                        "context_signatures": [],
                    },
                },
            },
            "limitations": ["synthetic fixture only"],
        })
        self.assertIn("Mirror Aegis", encoded)
        self.assertIn("Fireball", encoded)
        self.assertIn("Mirror Aegis", markdown)
        self.assertIn("Fireball", markdown)
        for sentinel in (
            "987654321", "876543210", "765432109", "PRIVATE_EVENT_A",
            "PRIVATE_MATCH_A", "PRIVATE_ACTOR_A", "PRIVATE_TARGET_A",
            "PRIVATE_NAME_A", "PRIVATE_NAME_B", "PRIVATE_SKILL_ID_A",
            "PRIVATE_UNLISTED_SKILL",
        ):
            self.assertNotIn(sentinel, encoded)
            self.assertNotIn(sentinel, markdown)

    def test_embedded_raw_context_is_nested_event_scoped_and_denominator_bound(self):
        records = [
            {"d": {"state": {"new_logs": [
                {"id": "PRIVATE_RAW_EVENT_A", "kind": "attack",
                 "details": {"kind": "attack",
                             "actor": {"key": "PRIVATE_RAW_ACTOR", "side": "ally"},
                             "target": {"key": "PRIVATE_RAW_TARGET", "side": "enemy"},
                             "skill": {"name": "Mirror Aegis"},
                             "formula": {"balanced_damage_base": 1001, "counter_multiplier": 0.5}}},
                {"id": "PRIVATE_RAW_EVENT_B", "kind": "attack",
                 "details": {"kind": "attack",
                             "actor": {"key": "PRIVATE_RAW_ACTOR_2", "side": "ally"},
                             "target": {"key": "PRIVATE_RAW_TARGET_2", "side": "enemy"},
                             "skill": {"name": "Fireball"},
                             "formula": {"splash_damage_base": 1002, "splash_damage_input": 1003, "splash_ratio": 0.1}}},
                {"id": "PRIVATE_RAW_EVENT_C", "kind": "status",
                 "details": {"kind": "status", "formula": {"unrelated": 1}}},
            ]}}},
            {"d": {"state": {"new_logs": []}}},
        ]
        report = summarize_raw_snapshots(records, expected_rows=2)
        self.assertEqual(report["snapshot_parent_denominator"], 2)
        self.assertEqual(report["nested_event_observation_denominator"], 3)
        context = report["event_formula_observations"]["same_object_context"]
        self.assertEqual(context["observation_denominator"], 2)
        self.assertEqual(context["context_signature_count"], 2)
        names = {row["canonical_skill_name"]: row["observations"] for row in context["context_signatures"]}
        self.assertEqual(names, {"Mirror Aegis": 1, "Fireball": 1})
        encoded = json.dumps(report, sort_keys=True)
        for sentinel in (
            "PRIVATE_RAW_EVENT_A", "PRIVATE_RAW_EVENT_B", "PRIVATE_RAW_ACTOR",
            "PRIVATE_RAW_TARGET", "PRIVATE_RAW_ACTOR_2", "PRIVATE_RAW_TARGET_2",
            "1001", "1002", "1003",
        ):
            self.assertNotIn(sentinel, encoded)


if __name__ == "__main__":
    unittest.main()
