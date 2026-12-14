from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))

from summarize_raw_effect_object_signatures import (
    RawEffectObjectSignatureError,
    _validated_skill_book_sha256,
    summarize_effect_member_signatures,
)


MISSING = object()


def unit(effects=MISSING):
    value = {"alive": True}
    if effects is not MISSING:
        value["effects"] = effects
    return value


def side_team(players=MISSING):
    team = {}
    if players is not MISSING:
        team["players_by_num"] = players
    return team


def raw_row(*, ally=MISSING, enemy=MISSING):
    teams = {}
    if ally is not MISSING:
        teams["ally"] = ally
    if enemy is not MISSING:
        teams["enemy"] = enemy
    return {"d": {"state": {"teams": teams}}}


class RawEffectObjectSignatureTests(unittest.TestCase):
    def test_same_effect_object_signatures_keep_object_and_snapshot_denominators_separate(self):
        full_effect = {
            "key": "private-effect-key-a",
            "kind": "Poison-private-label",
            "label": "private display string",
            "turns": 2,
            "value": "private numeric-looking value",
            "unmodeled_member": "private extra value",
        }
        same_fixed_shape_other_private_values = {
            "key": "private-effect-key-b",
            "kind": "different raw kind",
            "label": "different raw label",
            "turns": 9,
            "value": {"private": "object"},
            "other_private_member": "secret",
        }
        partial_effect = {
            "kind": "unmapped raw kind",
            "turns": 0,
            "another_private_member": "not emitted",
        }
        records = [
            raw_row(
                ally=side_team({
                    "private-slot-key-a": unit([full_effect, same_fixed_shape_other_private_values]),
                    "private-slot-key-b": unit([full_effect, partial_effect]),
                }),
                enemy=side_team({"private-enemy-slot": unit([])}),
            ),
            raw_row(
                ally=side_team({
                    "private-slot-key-c": unit([full_effect]),
                    "private-slot-key-d": unit("not-an-array"),
                }),
                enemy=side_team({"private-enemy-slot-2": unit(None)}),
            ),
            raw_row(ally=side_team({}), enemy=None),
            {"d": {"state": {}}},
        ]

        report = summarize_effect_member_signatures(records, expected_rows=4)

        self.assertEqual(report["raw_snapshot_rows"], 4)
        self.assertEqual(report["sides"]["ally"]["effect_object_occurrences"], 5)
        self.assertEqual(report["sides"]["ally"]["snapshots_with_effect_objects"], 2)
        self.assertEqual(report["sides"]["enemy"]["effect_object_occurrences"], 0)
        self.assertEqual(report["sides"]["enemy"]["snapshots_with_effect_objects"], 0)

        full = next(
            item for item in report["signatures"]
            if item["side"] == "ally" and item["key"] == "nonempty_string"
            and item["kind"] == "nonempty_string" and item["label"] == "nonempty_string"
            and item["turns"] == "number_positive" and item["value"] == "nonempty_string"
            and item["unmodeled_member_count_bucket"] == "one"
        )
        self.assertEqual(full["effect_object_occurrences"], 3)
        self.assertEqual(full["snapshot_rows"], 2)

        partial = next(item for item in report["signatures"] if item["side"] == "ally" and item["key"] == "absent")
        self.assertEqual(partial["kind"], "nonempty_string")
        self.assertEqual(partial["label"], "absent")
        self.assertEqual(partial["turns"], "number_zero")
        self.assertEqual(partial["value"], "absent")

        self.assertEqual(
            report["sides"]["ally"]["effect_array_shape_counts"],
            {
                "missing": 0,
                "null": 0,
                "empty_array": 0,
                "nonempty_array": 3,
                "malformed_type": 1,
            },
        )
        self.assertEqual(report["sides"]["enemy"]["effect_array_shape_counts"]["empty_array"], 1)
        self.assertEqual(report["sides"]["enemy"]["effect_array_shape_counts"]["null"], 1)

        serialized = json.dumps(report, sort_keys=True)
        for private in (
            "private-slot-key-a", "private-effect-key-a", "Poison-private-label",
            "private display string", "private numeric-looking value",
            '"unmodeled_member":', "another_private_member", "private-enemy-slot",
            "private extra value",
        ):
            self.assertNotIn(private, serialized)

    def test_all_r244_member_state_labels_are_fixed_and_values_are_not_emitted(self):
        effect_rows = [
            {"key": "", "kind": None, "label": False, "turns": 0, "value": []},
            {"key": "x", "kind": True, "label": {}, "turns": -2, "value": {"x": 1}},
            {"key": ["x"], "kind": 1.5, "label": "visible-but-not-emitted", "turns": "2", "value": "value"},
        ]
        report = summarize_effect_member_signatures(
            [raw_row(ally=side_team({"slot-secret": unit(effect_rows)}))],
            expected_rows=1,
        )
        signatures = report["signatures"]
        states = {
            (item["key"], item["kind"], item["label"], item["turns"], item["value"])
            for item in signatures
        }
        self.assertIn(("empty_string", "null", "boolean_false", "number_zero", "empty_array"), states)
        self.assertIn(("nonempty_string", "boolean_true", "empty_object", "number_negative", "nonempty_object"), states)
        self.assertIn(("nonempty_array", "number_positive", "nonempty_string", "nonempty_string", "nonempty_string"), states)
        self.assertNotIn("visible-but-not-emitted", json.dumps(report))
        self.assertNotIn("private", json.dumps(report["signatures"]))

    def test_non_object_effect_items_and_roster_values_are_counted_without_echoing(self):
        records = [
            raw_row(ally=side_team({
                "slot-hidden": unit([None, "raw event text", 7, {"key": "private", "turns": 1}]),
                "bad-slot": "raw roster value",
            }))
        ]
        report = summarize_effect_member_signatures(records, expected_rows=1)
        side = report["sides"]["ally"]
        self.assertEqual(side["roster_unit_object_denominator"], 1)
        self.assertEqual(side["non_object_roster_slot_values"], 1)
        self.assertEqual(side["non_object_effect_item_occurrences"], 3)
        self.assertEqual(side["effect_object_occurrences"], 1)
        self.assertNotIn("raw event text", json.dumps(report))
        self.assertNotIn("raw roster value", json.dumps(report))

    def test_missing_null_empty_and_malformed_side_containers_reconcile_per_snapshot(self):
        records = [
            raw_row(ally=side_team({})),
            raw_row(ally=None),
            raw_row(ally="malformed"),
            {"d": {"state": {}}},
        ]
        report = summarize_effect_member_signatures(records, expected_rows=4)
        counts = report["sides"]["ally"]["team_parent_shape_counts"]
        self.assertEqual(counts["nonempty_object"], 1)
        self.assertEqual(counts["null"], 1)
        self.assertEqual(counts["malformed_type"], 1)
        self.assertEqual(counts["parent_missing"], 1)
        self.assertEqual(sum(counts.values()), 4)
        self.assertEqual(report["sides"]["ally"]["players_by_num_shape_counts"]["empty_object"], 1)

    def test_unmodeled_member_names_are_only_bucketed(self):
        effects = [
            {"key": "a"},
            {"key": "b", **{"opaque_extra_a": 1}},
            {"key": "c", **{"opaque_extra_b": 1, "opaque_extra_c": 2}},
            {"key": "d", **{f"opaque_extra_{index}": index for index in range(5)}},
        ]
        report = summarize_effect_member_signatures(
            [raw_row(ally=side_team({"private-slot": unit(effects)}))],
            expected_rows=1,
        )
        buckets = {item["unmodeled_member_count_bucket"] for item in report["signatures"]}
        self.assertEqual(buckets, {"zero", "one", "two_to_four", "five_plus"})
        serialized = json.dumps(report)
        for name in ("opaque_extra_a", "opaque_extra_b", "private-slot"):
            self.assertNotIn(name, serialized)

    def test_exact_canonical_aegis_label_matches_are_aggregate_only(self):
        exact_a = {
            "key": "private-aegis-effect-a",
            "kind": "private-aegis-kind",
            "label": "Aegis Intervention",
            "turns": 2,
            "value": "private-aegis-value",
        }
        exact_b = {
            "key": "private-aegis-effect-b",
            "kind": "private-aegis-kind-b",
            "label": "Aegis Intervention",
            "turns": 0,
            "value": 9,
        }
        exact_enemy = {
            "key": "private-enemy-effect",
            "kind": "private-enemy-kind",
            "label": "Aegis Intervention",
            "turns": "opaque",
            "value": 4,
        }
        near_matches = [
            {"label": "Aegis intervention", "turns": 1},
            {"label": "Aegis Intervention (protected)", "turns": 1},
        ]
        records = [
            raw_row(
                ally=side_team({
                    "private-ally-slot-a": unit([exact_a, exact_b]),
                    "private-ally-slot-b": unit([exact_a, near_matches[0]]),
                }),
                enemy=side_team({
                    "private-enemy-slot": unit([exact_enemy, near_matches[1]]),
                }),
            ),
            raw_row(
                ally=side_team({"private-ally-slot-c": unit([near_matches[0]])}),
                enemy=side_team({}),
            ),
        ]

        report = summarize_effect_member_signatures(records, expected_rows=2)
        evidence = report["focused_exact_label_evidence"]
        self.assertEqual(report["schema"], "veyra.historical_pvp_raw_effect_object_signatures.v2")
        self.assertEqual(evidence["filter_field"], "effect.label")
        self.assertEqual(evidence["match_mode"], "exact_string_equality")

        aegis = evidence["by_skill_alias"]["aegis_intervention"]
        ally = aegis["ally"]
        self.assertEqual(ally["effect_object_occurrences"], 3)
        self.assertEqual(ally["roster_unit_objects_with_match"], 2)
        self.assertEqual(ally["snapshot_rows_with_match"], 1)
        self.assertEqual(
            ally["roster_unit_match_multiplicity"],
            {"one": 1, "two": 1, "three_or_more": 0},
        )
        self.assertEqual(
            ally["matched_object_turns_source_state_counts"],
            {"number_positive": 2, "number_zero": 1},
        )

        enemy = aegis["enemy"]
        self.assertEqual(enemy["effect_object_occurrences"], 1)
        self.assertEqual(enemy["roster_unit_objects_with_match"], 1)
        self.assertEqual(enemy["snapshot_rows_with_match"], 1)
        self.assertEqual(
            enemy["roster_unit_match_multiplicity"],
            {"one": 1, "two": 0, "three_or_more": 0},
        )
        self.assertEqual(
            enemy["matched_object_turns_source_state_counts"],
            {"nonempty_string": 1},
        )

        serialized = json.dumps(report, sort_keys=True)
        for private in (
            "Aegis Intervention",
            "private-aegis-effect-a",
            "private-aegis-kind",
            "private-aegis-value",
            "private-enemy-slot",
            "Aegis intervention",
            "Aegis Intervention (protected)",
        ):
            self.assertNotIn(private, serialized)
        self.assertTrue(report["scope"]["focused_effect_label_filter_uses_canonical_skill_book_names"])
        self.assertTrue(report["scope"]["focused_effect_label_matches_are_exact_string_only"])
        self.assertFalse(report["scope"]["focused_effect_label_values_emitted"])
        self.assertFalse(report["scope"]["focused_effect_label_match_establishes_effect_identity"])

    def test_canonical_skill_book_is_hashed_and_missing_focused_name_fails_closed(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "skill_book.json"
            path.write_text(
                json.dumps({"skills": {"Aegis Intervention": {"cost": 6}}}),
                encoding="utf-8",
            )
            digest = _validated_skill_book_sha256(path)
            self.assertRegex(digest, r"^[0-9a-f]{64}$")

            path.write_text(json.dumps({"skills": {"Other Skill": {}}}), encoding="utf-8")
            with self.assertRaisesRegex(
                RawEffectObjectSignatureError,
                "do not resolve in the canonical skill book",
            ):
                _validated_skill_book_sha256(path)

            path.unlink()
            with self.assertRaisesRegex(
                RawEffectObjectSignatureError,
                "Canonical skill book is unavailable or invalid",
            ):
                _validated_skill_book_sha256(path)

    def test_signature_limit_fails_closed(self):
        records = [
            raw_row(ally=side_team({"slot-a": unit([{"key": "a"}])})),
            raw_row(ally=side_team({"slot-b": unit([{"kind": ""}])})),
        ]
        with self.assertRaisesRegex(RawEffectObjectSignatureError, "exceeds the pinned safety limit"):
            summarize_effect_member_signatures(records, expected_rows=2, max_signatures=1)

    def test_snapshot_denominator_must_match(self):
        with self.assertRaisesRegex(RawEffectObjectSignatureError, "differs from the pinned denominator"):
            summarize_effect_member_signatures([raw_row()], expected_rows=2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
