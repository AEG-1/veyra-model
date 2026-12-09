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
