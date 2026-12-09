from __future__ import annotations
import json
import unittest
from scripts.historical_pvp_corpus.analyze_raw_cursor_log_links import (
    CursorLogLinkError, summarize_cursor_log_links,
)

class RawCursorLogLinkTests(unittest.TestCase):
    def test_candidate_links_are_same_match_scoped_and_aliases_remain_distinct(self):
        raw = [
            {"d": {"matchId": "m1", "state": {"last_log_id": 10, "new_logs": [{"id": 10}, {"id": 11}]}}},
            {"d": {"matchId": "m2", "state": {"last_log_id": 20, "new_logs": []}}},
            {"d": {"matchId": "m3", "state": {"last_log_id": 99, "new_logs": None}}},
            {"d": {"state": {"last_log_id": 10, "new_logs": "malformed"}}},
        ]
        logs = [
            {"d": {"matchId": "m1", "id": 10, "logId": 10}},
            {"d": {"matchId": "m1", "id": 100, "logId": 10}},
            {"d": {"matchId": "m1", "id": 11, "logId": 11}},
            {"d": {"matchId": "m2", "id": 20, "logId": 20}},
        ]
        report = summarize_cursor_log_links(raw, logs, expected_raw_rows=4, expected_log_rows=4)
        self.assertEqual(report["rows"], {"raw": 4, "logs": 4})
        self.assertEqual(report["candidate_linkage"]["logId"]["last_log_id"]["join_outcomes"], {
            "ambiguous_multiple_log_rows": 1, "no_log_row": 1, "one_log_row": 1})
        self.assertEqual(report["candidate_linkage"]["id"]["last_log_id"]["join_outcomes"], {
            "no_log_row": 1, "one_log_row": 2})
        self.assertEqual(report["candidate_linkage"]["logId"]["new_logs_id"]["join_outcomes"], {
            "ambiguous_multiple_log_rows": 1, "one_log_row": 1})
        self.assertEqual(report["candidate_linkage"]["id"]["new_logs_id"]["join_outcomes"], {"one_log_row": 2})
        self.assertEqual(report["raw"]["candidate_occurrences_without_valid_match_id"], {
            "last_log_id": 1, "new_logs_id": 0})
        self.assertEqual(report["logs"]["id_vs_logId_same_row"], {"different": 1, "equal": 3})
        self.assertFalse(report["scope"]["cursor_semantics_established"])
        emitted = json.dumps(report, sort_keys=True)
        for secret in ("m1", "m2", "m3", "private", "100"): self.assertNotIn(secret, emitted)

    def test_embedded_event_shapes_join_only_unique_same_match_logid_rows(self):
        raw = [
            {"d": {"matchId": "private-match-A", "state": {"new_logs": [
                {"id": 900000001, "datetime": "private-time-1", "details": {
                    "kind": "attack",
                    "actor": {"key": "private-actor", "side": "ally"},
                    "target": {"key": "private-target", "side": "enemy"},
                    "skill": {"id": 999, "name": "private-skill"},
                    "formula": {"damage": 123456},
                }},
                {"id": 900000001, "details": {
                    "kind": "heal", "actor": None, "target": {},
                    "skill": None, "formula": None,
                }},
                {"id": 900000002, "details": {"kind": "private-unlisted-kind"}},
                # Distinct unknown kind strings on one typed pair collapse to one joined signature.
                {"id": 900000006, "details": {"kind": "private-unknown-kind-a"}},
                {"id": 900000006, "details": {"kind": "private-unknown-kind-b"}},
                {"id": "900000001", "details": {"kind": "attack"}},
            ]}}},
            {"d": {"matchId": "private-match-A", "state": {"new_logs": [
                {"id": 900000003, "details": {
                    "kind": "private-unlisted-kind",
                    "actor": {"side": "private-raw-side"},
                    "target": None,
                    "skill": "private-malformed-skill",
                    "formula": ["private-formula"],
                }},
            ]}}},
            {"d": {"matchId": "private-match-B", "state": {"new_logs": [
                {"id": 900000004, "details": {"kind": "support"}},
            ]}}},
            {"d": {"state": {"new_logs": [
                {"id": 900000005, "details": {"kind": "attack"}},
            ]}}},
        ]
        logs = [
            {"d": {"matchId": "private-match-A", "logId": 900000001, "id": 910000001,
                   "kind": "damage", "details": {
                       "kind": "attack",
                       "actor": {"name": "private-log-actor", "side": "ally"},
                       "target": {"name": "private-log-target", "side": "enemy"},
                       "skill": {"id": 888, "name": "private-log-skill"},
                       "formula": {"damage": 654321},
                   }}},
            {"d": {"matchId": "private-match-A", "logId": 900000003, "id": 910000003,
                   "kind": "private-standalone-kind", "details": {
                       "kind": "private-standalone-details-kind",
                       "actor": {"side": "private-log-side"},
                       "target": None,
                       "skill": "private-log-skill",
                       "formula": ["private-log-formula"],
                   }}},
            {"d": {"matchId": "private-match-A", "logId": 900000006, "id": 910000007,
                   "kind": "private-other-standalone-kind",
                   "details": {"kind": "private-other-standalone-details-kind"}}},
            {"d": {"matchId": "private-match-B", "logId": 900000004, "id": 910000004,
                   "kind": "effect_apply", "details": {"kind": "effect_apply"}}},
            {"d": {"matchId": "private-match-B", "logId": 900000004, "id": 910000006,
                   "kind": "effect_tick", "details": {"kind": "effect_tick"}}},
            # The numeric ID is equal, but the different match must never join.
            {"d": {"matchId": "private-match-C", "logId": 900000001, "id": 910000005,
                   "kind": "attack", "details": {"kind": "attack"}}},
        ]

        report = summarize_cursor_log_links(
            raw, logs, expected_raw_rows=4, expected_log_rows=6
        )
        linkage = report["embedded_standalone_event_shape_linkage"]
        # A numeric identifier and its string representation are separate typed candidate pairs.
        self.assertEqual(linkage["raw_event_candidate_pairs"], 6)
        self.assertEqual(linkage["raw_event_occurrences_with_valid_match_scoped_candidate"], 8)
        self.assertEqual(linkage["candidate_pairs_by_join_outcome"], {
            "no_log_row": 2, "one_log_row": 3, "ambiguous_multiple_log_rows": 1,
        })
        self.assertEqual(linkage["event_occurrences_by_join_outcome"], {
            "no_log_row": 2, "one_log_row": 5, "ambiguous_multiple_log_rows": 1,
        })
        self.assertEqual(linkage["uniquely_linked_event_occurrences"], 5)
        self.assertEqual(linkage["joined_signature_count"], 4)
        self.assertFalse(linkage["raw_identifiers_or_values_emitted"])
        self.assertFalse(linkage["signature_field_values_are_emitted"])
        self.assertFalse(linkage["same_match_candidate_link_is_event_identity_or_temporal_proof"])

        joined = linkage["joined_signatures"]
        self.assertEqual({item["embedded_event_kind"] for item in joined}, {"attack", "heal", "other_kind"})
        self.assertEqual({item["standalone_log_top_level_kind"] for item in joined}, {"damage", "other_kind"})
        self.assertEqual({item["standalone_log_details_kind"] for item in joined}, {"attack", "other_kind"})
        self.assertEqual(sum(item["embedded_event_occurrences"] for item in joined), 5)
        # Two embedded occurrences share one candidate pair and one standalone row.
        self.assertEqual(sum(item["candidate_pair_signature_memberships"] for item in joined), 4)
        unknown = next(item for item in joined if item["actor_side_pair"] == "other_string__other_string")
        self.assertEqual(unknown["standalone_log_top_level_kind"], "other_kind")
        self.assertEqual(unknown["standalone_log_details_kind"], "other_kind")
        self.assertEqual(unknown["actor_side_pair"], "other_string__other_string")
        self.assertEqual(unknown["target_shape_pair"], "null__null")
        self.assertEqual(unknown["skill_shape_pair"], "malformed_type__malformed_type")
        self.assertEqual(unknown["formula_shape_pair"], "malformed_type__malformed_type")
        collapsed = next(item for item in joined if item["actor_shape_pair"] == "absent__absent")
        self.assertEqual(collapsed["embedded_event_kind"], "other_kind")
        self.assertEqual(collapsed["standalone_log_top_level_kind"], "other_kind")
        self.assertEqual(collapsed["standalone_log_details_kind"], "other_kind")
        self.assertEqual(collapsed["embedded_event_occurrences"], 2)
        # Two raw values collapse to one signature for the same candidate pair.
        self.assertEqual(collapsed["candidate_pair_signature_memberships"], 1)
        attack = next(item for item in joined if item["embedded_event_kind"] == "attack")
        self.assertEqual(attack["details_shape_pair"], "nonempty_object__nonempty_object")
        self.assertEqual(attack["actor_shape_pair"], "nonempty_object__nonempty_object")
        self.assertEqual(attack["actor_side_pair"], "ally__ally")
        self.assertEqual(attack["target_side_pair"], "enemy__enemy")
        self.assertEqual(attack["skill_shape_pair"], "nonempty_object__nonempty_object")
        self.assertEqual(attack["formula_shape_pair"], "nonempty_object__nonempty_object")

        emitted = json.dumps(report, sort_keys=True)
        for secret in (
            "private-match-A", "private-match-B", "private-match-C",
            "private-actor", "private-target", "private-skill", "private-log-actor",
            "private-log-target", "private-log-skill", "private-unlisted-kind",
            "private-raw-side", "private-log-side", "private-malformed-skill", "private-formula",
            "private-log-formula", "private-standalone-kind", "private-standalone-details-kind",
            "private-time-1", "123456", "654321", "999", "888",
            "900000001", "900000002", "900000003", "900000004", "900000005", "900000006",
            "910000001", "910000003", "910000004", "910000005", "910000006", "910000007",
        ):
            self.assertNotIn(secret, emitted)

    def test_joined_signature_cardinality_limit_fails_closed(self):
        raw_events = []
        log_rows = []
        shapes = (
            "absent", "null", "empty_object", "nonempty_object", "malformed_type",
        )
        for index in range(513):
            value = index
            details = {"kind": "attack"}
            for key in ("actor", "target", "skill", "formula"):
                shape = shapes[value % len(shapes)]
                value //= len(shapes)
                if shape == "absent":
                    continue
                if shape == "null":
                    details[key] = None
                elif shape == "empty_object":
                    details[key] = {}
                elif shape == "nonempty_object":
                    details[key] = {"side": "ally"} if key in ("actor", "target") else {"opaque": "private"}
                else:
                    details[key] = "private-malformed-value"
            log_id = index + 1
            raw_events.append({"id": log_id, "details": details})
            log_rows.append({
                "d": {
                    "matchId": "private-match",
                    "logId": log_id,
                    "kind": "damage",
                    "details": {
                        "kind": "attack",
                        "actor": {"side": "ally"},
                        "target": {"side": "enemy"},
                        "skill": {},
                        "formula": {},
                    },
                }
            })

        raw = [{"d": {"matchId": "private-match", "state": {"new_logs": raw_events}}}]
        with self.assertRaisesRegex(CursorLogLinkError, "distinct embedded/standalone joined signatures exceed"):
            summarize_cursor_log_links(
                raw, log_rows, expected_raw_rows=1, expected_log_rows=len(log_rows)
            )

    def test_null_missing_boolean_string_and_malformed_states_remain_distinct(self):
        raw = [
            {"d": {"matchId": "m1", "state": {"last_log_id": None, "new_logs": None}}},
            {"d": {"matchId": "m2", "state": {"new_logs": []}}},
            {"d": {"matchId": "m3", "state": {"last_log_id": False, "new_logs": {}}}},
            {"d": {"matchId": "m4", "state": {"last_log_id": "", "new_logs": [None]}}},
            {"d": {"matchId": "m5", "state": {}}},
        ]
        report = summarize_cursor_log_links(raw, [], expected_raw_rows=5, expected_log_rows=0)
        self.assertEqual(report["raw"]["last_log_id_states"], {
            "boolean_false": 1, "missing": 2, "null": 1, "empty_string": 1})
        self.assertEqual(report["raw"]["new_logs_array_states"], {
            "empty_array": 1, "empty_object": 1, "missing": 1, "null": 1, "nonempty_array": 1})
        self.assertEqual(report["raw"]["new_logs_items"]["shape_states"], {"malformed_non_object": 1})

    def test_duplicate_log_keys_are_ambiguous_not_first_row_wins(self):
        raw = [{"d": {"matchId": "m1", "state": {"last_log_id": 8}}}]
        logs = [{"d": {"matchId": "m1", "id": 1, "logId": 8}}, {"d": {"matchId": "m1", "id": 2, "logId": 8}}]
        report = summarize_cursor_log_links(raw, logs, expected_raw_rows=1, expected_log_rows=2)
        self.assertEqual(report["candidate_linkage"]["logId"]["last_log_id"]["join_outcomes"], {
            "ambiguous_multiple_log_rows": 1})

    def test_different_match_ids_do_not_join_even_when_log_ids_match(self):
        raw = [{"d": {"matchId": "m1", "state": {"last_log_id": 8}}}]
        logs = [{"d": {"matchId": "m2", "id": 8, "logId": 8}}]
        report = summarize_cursor_log_links(raw, logs, expected_raw_rows=1, expected_log_rows=1)
        for alias in ("id", "logId"):
            self.assertEqual(report["candidate_linkage"][alias]["last_log_id"]["join_outcomes"], {"no_log_row": 1})

    def test_numeric_and_string_identifiers_are_not_coerced_together(self):
        raw = [{"d": {"matchId": "m1", "state": {"last_log_id": 8}}}]
        logs = [{"d": {"matchId": "m1", "id": "8", "logId": "8"}}]
        report = summarize_cursor_log_links(raw, logs, expected_raw_rows=1, expected_log_rows=1)
        for alias in ("id", "logId"):
            self.assertEqual(report["candidate_linkage"][alias]["last_log_id"]["join_outcomes"], {"no_log_row": 1})

    def test_numeric_match_ids_join_without_coercing_string_match_ids(self):
        raw = [
            {"d": {"matchId": 12, "state": {"last_log_id": 7}}},
            {"d": {"matchId": "12", "state": {"last_log_id": 7}}},
        ]
        logs = [{"d": {"matchId": 12.0, "id": 7, "logId": 7}}]
        report = summarize_cursor_log_links(raw, logs, expected_raw_rows=2, expected_log_rows=1)
        self.assertEqual(report["candidate_linkage"]["logId"]["last_log_id"]["join_outcomes"], {
            "no_log_row": 1, "one_log_row": 1})
        self.assertEqual(report["candidate_linkage"]["id"]["last_log_id"]["join_outcomes"], {
            "no_log_row": 1, "one_log_row": 1})
        self.assertEqual(report["raw"]["distinct_raw_match_ids"], 2)
        self.assertEqual(report["raw"]["raw_rows_with_valid_match_id"], 2)
        self.assertNotIn('"12"', json.dumps(report, sort_keys=True))

    def test_state_parent_shapes_preserve_absent_null_malformed_and_empty(self):
        raw = [
            {"d": {}},
            {"d": {"state": None}},
            {"d": {"state": []}},
            {"d": {"state": "malformed"}},
            {"d": {"state": {}}},
            {"d": {"state": {"match": None}}},
            {"d": {"state": {"match": []}}},
            {"d": {"state": {"match": {}}}},
        ]
        report = summarize_cursor_log_links(raw, [], expected_raw_rows=8, expected_log_rows=0)
        self.assertEqual(report["raw"]["state_parent_shape_states"], {
            "empty_object": 1, "empty_array": 1, "missing": 1, "nonempty_object": 3,
            "nonempty_string": 1, "null": 1})
        self.assertEqual(report["raw"]["state_match_parent_shape_states"], {
            "empty_array": 1, "empty_object": 1, "missing": 1, "null": 1,
            "parent_empty_array": 1, "parent_missing": 1,
            "parent_nonempty_string": 1, "parent_null": 1})
        self.assertEqual(sum(report["raw"]["state_parent_shape_states"].values()), 8)
        self.assertEqual(sum(report["raw"]["state_match_parent_shape_states"].values()), 8)
        emitted = json.dumps(report, sort_keys=True)
        self.assertNotIn("malformed", emitted)
        self.assertNotIn('"state"', emitted)

    def test_row_denominators_fail_closed(self):
        with self.assertRaises(CursorLogLinkError):
            summarize_cursor_log_links([], [], expected_raw_rows=1, expected_log_rows=0)
        with self.assertRaises(CursorLogLinkError):
            summarize_cursor_log_links([], [], expected_raw_rows=0, expected_log_rows=1)

    def test_malformed_records_fail_closed(self):
        with self.assertRaises(CursorLogLinkError):
            summarize_cursor_log_links(["not-an-object"], [], expected_raw_rows=1, expected_log_rows=0)
        with self.assertRaises(CursorLogLinkError):
            summarize_cursor_log_links([], [None], expected_raw_rows=0, expected_log_rows=1)

if __name__ == "__main__":
    unittest.main()
