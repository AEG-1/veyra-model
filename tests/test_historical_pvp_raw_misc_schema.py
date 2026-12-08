from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))

from summarize_raw_misc_schema import (
    EXPECTED_BOOLEAN_PATHS,
    RawMiscSchemaError,
    _parse_constant,
    json_type_and_shape,
    summarize_family_records,
)


MISSING = object()


def raw_row(*, auto_play=False, party_auto_play=False, fast_enemy_turns=False,
            fully_player_controlled=False, caravan=MISSING, token_balance=0,
            extra=None):
    match = {
        "auto_play": auto_play,
        "party_auto_play": party_auto_play,
        "fast_enemy_turns": fast_enemy_turns,
        "fully_player_controlled": fully_player_controlled,
    }
    me = {"tokens": token_balance}
    if caravan is not MISSING:
        me["caravan_auto_play"] = caravan
    state = {"match": match, "me": me}
    if extra is not None:
        state["match"]["private_map_for_player"] = extra
    return {"type": "raw", "d": {"state": state}}


class RawMiscSchemaPresenceTests(unittest.TestCase):
    def test_json_type_and_shape_distinguish_null_empty_zero_false_and_malformed(self):
        values = [
            (None, ("null", "null")),
            (False, ("boolean", "boolean_false")),
            (True, ("boolean", "boolean_true")),
            (0, ("number", "number_zero")),
            (-2, ("number", "number_negative")),
            (1.5, ("number", "number_positive")),
            ("", ("string", "empty_string")),
            ("  ", ("string", "empty_string")),
            ("value", ("string", "nonempty_string")),
            ([], ("array", "empty_array")),
            ([1], ("array", "nonempty_array")),
            ({}, ("object", "empty_object")),
            ({"x": 1}, ("object", "nonempty_object")),
            (_parse_constant("NaN"), ("malformed", "malformed_nonstandard_number")),
            (set(), ("malformed", "malformed_other_type")),
        ]
        for value, expected in values:
            with self.subTest(expected=expected):
                self.assertEqual(json_type_and_shape(value), expected)

    def test_row_presence_and_nested_occurrences_have_separate_denominators(self):
        rows = [
            raw_row(auto_play=False, token_balance=0, caravan=MISSING,
                    extra={"private_player_998877": [{"email": "private@example.invalid"}]}),
            raw_row(auto_play=True, token_balance="", caravan=False,
                    extra={"private_other_player": [{"secretToken": "do-not-emit"}]}),
            raw_row(auto_play="false", token_balance=None, caravan=MISSING),
        ]
        result = summarize_family_records(rows, family="raw", expected_rows=3)
        fields = {field["path"]: field for field in result["field_paths"]}

        auto = fields["d.state.match.auto_play"]
        self.assertEqual(auto["row_denominator"], 3)
        self.assertEqual(auto["rows_present"], 3)
        self.assertEqual(auto["rows_absent"], 0)
        self.assertEqual(auto["value_shape_counts"], {
            "boolean_false": 1, "boolean_true": 1, "nonempty_string": 1
        })
        self.assertEqual(auto["contract_state_counts"], {
            "missing": 0, "null": 0, "boolean_true": 1,
            "boolean_false": 1, "malformed_type": 1
        })

        caravan = fields["d.state.me.caravan_auto_play"]
        self.assertEqual(caravan["rows_present"], 1)
        self.assertEqual(caravan["rows_absent"], 2)
        self.assertEqual(caravan["contract_state_counts"], {
            "missing": 2, "null": 0, "boolean_true": 0,
            "boolean_false": 1, "malformed_type": 0
        })

        tokens = fields["d.state.me.tokens"]
        self.assertEqual(tokens["rows_present"], 3)
        self.assertEqual(tokens["value_shape_counts"], {
            "null": 1, "empty_string": 1, "number_zero": 1
        })
        redacted_paths = [path for path in fields if "{redacted_key}" in path]
        self.assertTrue(redacted_paths)
        self.assertEqual(fields["d.state.match.{redacted_key}"]["rows_present"], 2)
        for field in result["field_paths"]:
            self.assertEqual(field["rows_present"] + field["rows_absent"], 3)
            self.assertEqual(sum(field["value_shape_counts"].values()), field["value_occurrences"])
        self.assertFalse(result["field_paths_truncated"])

        encoded = json.dumps(result, sort_keys=True)
        for secret in (
            "private_player_998877", "private_other_player",
            "private@example.invalid", "do-not-emit", "secretToken",
        ):
            self.assertNotIn(secret, encoded)

    def test_misc_family_uses_its_own_explicit_row_denominator(self):
        rows = [
            {"type": "misc", "d": {"ver": "0.5.3.0", "ended": None, "rewards": []}},
            {"type": "misc", "d": {"ver": "0.5.3.0", "ended": True, "rewards": []}},
        ]
        result = summarize_family_records(rows, family="misc", expected_rows=2)
        fields = {field["path"]: field for field in result["field_paths"]}
        self.assertEqual(result["rows"], 2)
        self.assertEqual(fields["d.ended"]["rows_present"], 2)
        self.assertEqual(fields["d.ended"]["value_shape_counts"], {
            "null": 1, "boolean_true": 1
        })
        self.assertEqual(fields["d.rewards"]["value_shape_counts"], {"empty_array": 2})
        encoded = json.dumps(result, sort_keys=True)
        self.assertNotIn("0.5.3.0", encoded)

    def test_known_boolean_paths_are_emitted_even_when_always_absent(self):
        result = summarize_family_records([{"type": "raw", "d": {}}], family="raw", expected_rows=1)
        fields = {field["path"]: field for field in result["field_paths"]}
        for path in EXPECTED_BOOLEAN_PATHS:
            self.assertIn(path, fields)
            self.assertEqual(fields[path]["rows_present"], 0)
            self.assertEqual(fields[path]["rows_absent"], 1)
            self.assertEqual(fields[path]["contract_state_counts"], {
                "missing": 1, "null": 0, "boolean_true": 0,
                "boolean_false": 0, "malformed_type": 0
            })

    def test_malformed_rows_and_wrong_family_fail_closed(self):
        with self.assertRaisesRegex(RawMiscSchemaError, "not an object"):
            summarize_family_records([None], family="raw", expected_rows=1)
        with self.assertRaisesRegex(RawMiscSchemaError, "Only pinned"):
            summarize_family_records([], family="logs", expected_rows=0)

    def test_scanned_row_denominator_must_reconcile(self):
        with self.assertRaisesRegex(RawMiscSchemaError, "scanned row count"):
            summarize_family_records([{"d": {}}], family="misc", expected_rows=2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
