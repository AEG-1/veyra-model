from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))

from summarize_raw_event_signatures import (
    EVENT_KIND_ALLOWLIST,
    SIDE_ALLOWLIST,
    RawEventSignatureError,
    render_markdown,
    summarize_raw_event_signatures,
)


MISSING = object()


def raw_row(new_logs=MISSING):
    state = {}
    if new_logs is not MISSING:
        state["new_logs"] = new_logs
    return {"type": "raw", "d": {"state": state}}


def event(kind, *, actor=MISSING, target=MISSING, skill=MISSING, formula=MISSING, text=None):
    details = {"kind": kind}
    for key, value in (
        ("actor", actor), ("target", target), ("skill", skill), ("formula", formula)
    ):
        if value is not MISSING:
            details[key] = value
    entry = {"details": details}
    if text is not None:
        entry["content"] = text
    return entry


class RawEventSameRowSignatureTests(unittest.TestCase):
    def test_same_row_direction_and_shape_signatures_preserve_both_denominators(self):
        attack_a = event(
            "attack",
            actor={"key": "actor-private-001", "name": "Private Actor A", "side": "ally"},
            target={"key": "target-private-002", "name": "Private Target B", "side": "enemy"},
            skill={"id": "skill-private-003", "name": "Private Skill"},
            formula={"damage": 987654},
            text="private event text must never appear",
        )
        attack_b = event(
            "attack",
            actor={"key": "different-actor-key", "name": "Private Actor C", "side": "ally"},
            target={"key": "different-target-key", "name": "Private Target D", "side": "enemy"},
            skill={"id": "different-skill-id"},
            formula={"damage": 123456},
            text="another private event text",
        )
        heal = event(
            "heal",
            actor={"name": "Private Healer", "side": "unexpected-side"},
            target={"name": "Private Healed Target", "side": None},
            skill=None,
            formula=MISSING,
        )
        unknown = event(
            "private-unlisted-kind",
            target={"side": "enemy"},
            formula={},
        )
        rows = [
            raw_row([attack_a, attack_b, heal, unknown]),
            raw_row([]),
            raw_row(),
            raw_row(None),
            raw_row("malformed-new-logs"),
            raw_row([None]),
            {"type": "raw"},
        ]

        report = summarize_raw_event_signatures(rows, expected_rows=7)
        signatures = report["signatures"]
        attack = next(item for item in signatures if item["event_kind_bucket"] == "attack")

        self.assertEqual(report["raw_snapshot_rows"], 7)
        self.assertEqual(report["raw_rows_with_nonempty_new_logs"], 2)
        self.assertEqual(report["nested_event_occurrences"], 5)
        self.assertEqual(report["distinct_same_row_signatures"], 4)
        self.assertEqual(attack["event_occurrences"], 2)
        self.assertEqual(attack["snapshot_rows"], 1)
        self.assertEqual(attack["actor_side_bucket"], "ally")
        self.assertEqual(attack["target_side_bucket"], "enemy")
        self.assertEqual(attack["side_relation"], "ally_to_enemy")
        self.assertEqual(attack["skill_shape"], "nonempty_object")
        self.assertEqual(attack["formula_shape"], "nonempty_object")

        self.assertEqual(report["new_logs_shape_counts"], {
            "missing": 1,
            "null": 1,
            "empty_array": 1,
            "nonempty_array": 2,
            "malformed_type": 1,
            "parent_not_object": 1,
        })
        self.assertEqual(report["event_kind_bucket_occurrences"], {
            "attack": 2,
            "heal": 1,
            "non_object_event_item": 1,
            "other_kind": 1,
        })
        unknown_kind = next(item for item in signatures if item["event_kind_bucket"] == "other_kind")
        self.assertEqual(unknown_kind["target_side_bucket"], "enemy")
        self.assertEqual(unknown_kind["side_relation"], "undetermined")
        self.assertTrue(report["scope"]["same_row_cooccurrence_only"])
        self.assertFalse(report["scope"]["raw_values_emitted"])
        self.assertFalse(report["scope"]["actor_target_names_or_keys_emitted"])

        encoded = json.dumps(report, sort_keys=True)
        for secret in (
            "actor-private-001", "target-private-002", "different-skill-id",
            "Private Actor A", "Private Healer", "private event text",
            "private-unlisted-kind", "unexpected-side", "987654", "123456",
        ):
            self.assertNotIn(secret, encoded)

        markdown = render_markdown({
            **report,
            "source": {
                "workflow_run_id": 1,
                "source_archive_sha256": "pinned-archive-digest",
                "parser_manifest_sha256": "pinned-manifest-digest",
                "raw_file_sha256": "pinned-raw-digest",
            },
        })
        self.assertIn("ally_to_enemy", markdown)
        self.assertIn("other_kind", markdown)
        self.assertNotIn("Private Actor", markdown)
        self.assertNotIn("private-unlisted-kind", markdown)

    def test_nested_presence_shapes_and_kind_states_are_bounded(self):
        rows = [raw_row([
            {},  # details absent
            {"details": None},  # details null
            {"details": "private malformed details"},  # details malformed
            {"details": {}},  # details empty, kind missing
            {"details": {
                "kind": None,
                "actor": None,
                "target": {},
                "skill": "private malformed skill",
                "formula": ["private formula value"],
            }},
            {"details": {
                "kind": "",
                "actor": {},
                "target": {"side": "ally", "private_key": "do-not-emit"},
                "skill": None,
                "formula": {},
            }},
            {"details": {"kind": 71}},
        ])]

        report = summarize_raw_event_signatures(rows, expected_rows=1)
        signatures = report["signatures"]
        self.assertEqual(report["nested_event_occurrences"], 7)
        self.assertEqual(report["distinct_same_row_signatures"], 7)
        self.assertEqual({item["details_shape"] for item in signatures}, {
            "absent", "null", "malformed_type", "empty_object", "nonempty_object",
        })
        self.assertEqual({item["event_kind_bucket"] for item in signatures}, {
            "untyped", "missing", "null", "empty_string", "malformed_type",
        })
        self.assertTrue(any(item["actor_shape"] == "null" for item in signatures))
        self.assertTrue(any(item["actor_shape"] == "empty_object" for item in signatures))
        self.assertTrue(any(item["target_shape"] == "empty_object" for item in signatures))
        self.assertTrue(any(item["target_shape"] == "nonempty_object" for item in signatures))
        self.assertTrue(any(item["skill_shape"] == "malformed_type" for item in signatures))
        self.assertTrue(any(item["skill_shape"] == "null" for item in signatures))
        self.assertTrue(any(item["formula_shape"] == "malformed_type" for item in signatures))
        self.assertTrue(any(item["formula_shape"] == "empty_object" for item in signatures))

        encoded = json.dumps(report, sort_keys=True)
        for secret in (
            "private malformed details", "private malformed skill", "private formula value",
            "do-not-emit", "71",
        ):
            self.assertNotIn(secret, encoded)

    def test_event_kind_and_side_allowlists_match_the_maintained_r246_projection(self):
        expected_kinds = {
            "attack", "passive", "status", "advanced_resource", "support",
            "npc_support", "heal", "revive", "splash", "npc_skill_damage",
        }
        self.assertEqual(EVENT_KIND_ALLOWLIST, expected_kinds)
        self.assertEqual(SIDE_ALLOWLIST, {"ally", "enemy"})
        report = summarize_raw_event_signatures(
            [raw_row([event(kind)]) for kind in sorted(expected_kinds)],
            expected_rows=len(expected_kinds),
        )
        self.assertEqual(set(report["event_kind_bucket_occurrences"]), expected_kinds)

    def test_distinct_signature_cap_fails_closed(self):
        rows = [raw_row([
            event("attack", actor={"side": "ally"}, target={"side": "enemy"}),
            event("heal", actor={"side": "ally"}, target={"side": "enemy"}),
        ])]
        with self.assertRaisesRegex(RawEventSignatureError, "safety limit"):
            summarize_raw_event_signatures(rows, expected_rows=1, max_signatures=1)

    def test_non_object_rows_and_row_denominator_mismatches_fail_closed(self):
        with self.assertRaisesRegex(RawEventSignatureError, "not an object"):
            summarize_raw_event_signatures([None], expected_rows=1)
        with self.assertRaisesRegex(RawEventSignatureError, "row count"):
            summarize_raw_event_signatures([raw_row([])], expected_rows=2)

    def test_parent_shapes_and_unknown_sides_do_not_emit_raw_strings(self):
        report = summarize_raw_event_signatures(
            [
                raw_row([event("attack", actor={"side": 17}, target={"side": "not-allowlisted"})]),
                {"type": "raw", "d": {"state": None}},
            ],
            expected_rows=2,
        )
        signature = report["signatures"][0]
        self.assertEqual(signature["actor_side_bucket"], "malformed_type")
        self.assertEqual(signature["target_side_bucket"], "other_string")
        self.assertEqual(signature["side_relation"], "undetermined")
        self.assertNotIn("not-allowlisted", json.dumps(report))
        self.assertNotIn("17", json.dumps(report))


if __name__ == "__main__":
    unittest.main(verbosity=2)
