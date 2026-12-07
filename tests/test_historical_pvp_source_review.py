from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
import tempfile
import unittest
from collections import Counter
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "historical_pvp_corpus" / "review_pinned_source_content.py"
spec = importlib.util.spec_from_file_location("veyra_source_review", SCRIPT)
source_review = importlib.util.module_from_spec(spec)
assert spec.loader is not None
sys.modules[spec.name] = source_review
spec.loader.exec_module(source_review)


class FakeConverter:
    @staticmethod
    def json_value_type(value):
        if value is None:
            return "null"
        if isinstance(value, bool):
            return "boolean"
        if isinstance(value, str):
            return "string"
        if isinstance(value, (int, float)):
            return "number"
        if isinstance(value, list):
            return "array"
        if isinstance(value, dict):
            return "object"
        return "unknown"


class SourceReviewHelperTests(unittest.TestCase):
    def test_pinned_git_blob_identity_rejects_modified_dependencies(self):
        import tempfile

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "dependency.py"
            path.write_bytes(b"pinned dependency\n")
            expected = source_review.git_blob_sha1(path)

            self.assertEqual(
                source_review.require_pinned_git_blob(path, expected, "Fixture"),
                expected,
            )

            path.write_bytes(b"modified dependency\n")
            with self.assertRaisesRegex(
                ValueError, "does not match its pinned Git blob identity"
            ):
                source_review.require_pinned_git_blob(path, expected, "Fixture")

        for digest in (
            source_review.EXPECTED_CONVERTER_GIT_BLOB_SHA1,
            source_review.EXPECTED_PRIVACY_AUDITOR_GIT_BLOB_SHA1,
            source_review.EXPECTED_SKILL_BOOK_GIT_BLOB_SHA1,
        ):
            self.assertRegex(digest, r"^[0-9a-f]{40}$")

    def test_git_blob_sha1_matches_git_object_identity(self):
        payload = b"pinned converter fixture"
        with tempfile.NamedTemporaryFile() as stream:
            stream.write(payload)
            stream.flush()
            expected = hashlib.sha1(
                f"blob {len(payload)}\\0".encode("ascii") + payload
            ).hexdigest()
            self.assertEqual(source_review.git_blob_sha1(Path(stream.name)), expected)

    def test_values_at_path_expands_only_explicit_array_segments(self):
        record = {
            "d": {
                "players": [
                    {"skills": [{"name": "known-skill"}, {"name": "private-unknown-skill"}]},
                    {"skills": []},
                ],
                "me": {"skills": []},
            }
        }

        present, values = source_review.values_at_path(record, "d.players[].skills")
        self.assertTrue(present)
        self.assertEqual(len(values), 2)
        self.assertEqual(values[0], [{"name": "known-skill"}, {"name": "private-unknown-skill"}])
        self.assertEqual(values[1], [])

        present_me, me_values = source_review.values_at_path(record, "d.me.skills")
        self.assertTrue(present_me)
        self.assertEqual(me_values, [[]])

        absent, missing = source_review.values_at_path(record, "d.teams[].skills")
        self.assertFalse(absent)
        self.assertEqual(missing, [])

    def test_skill_aggregation_preserves_only_counts_and_value_categories(self):
        stats = source_review.new_skill_stats()
        known_names = {"frost bolt"}
        descriptors = [
            {
                "name": "Frost Bolt",
                "id": "secret-skill-id-987654",
                "cost": 0,
                "full": False,
                "target": ["enemy"],
                "multiplier": 1.25,
            },
            {
                "name": "Private Unknown Skill Name",
                "id": 771234567,
                "cost": None,
                "full": True,
                "target": {"mode": "enemy"},
                "multiplier": 0,
            },
        ]
        source_review.record_skill_container(
            [descriptors, [], "Frost Bolt"],
            stats,
            known_names,
            FakeConverter,
        )
        serialized = source_review.serialize_skill_stats(stats)
        encoded = json.dumps(serialized, sort_keys=True)

        self.assertEqual(stats["containerValues"], 3)
        self.assertEqual(stats["nonemptyArrays"], 1)
        self.assertEqual(stats["emptyArrays"], 1)
        self.assertEqual(stats["arrayEntries"], 2)
        self.assertEqual(stats["descriptorCount"], 3)
        self.assertEqual(stats["knownNameOccurrences"], 2)
        self.assertEqual(stats["unrecognizedNameOccurrences"], 1)
        self.assertEqual(serialized["uniqueKnownNames"], 1)
        self.assertEqual(serialized["uniqueUnrecognizedNames"], 1)
        self.assertEqual(serialized["costCategories"], {
            "null": 1,
            "number_zero": 1,
        })
        self.assertEqual(serialized["fullCategories"], {
            "boolean_false": 1,
            "boolean_true": 1,
        })
        self.assertEqual(serialized["targetTypes"], {
            "array": 1,
            "object": 1,
        })
        self.assertNotIn("Frost Bolt", encoded)
        self.assertNotIn("Private Unknown Skill Name", encoded)
        self.assertNotIn("secret-skill-id-987654", encoded)
        self.assertNotIn("771234567", encoded)
        self.assertNotIn("1.25", encoded)

    def test_path_observations_emit_only_types_and_timestamp_states(self):
        group = source_review.new_path_group(("d.dt", "d.t"))
        record = {
            "d": {
                "dt": "2026-12-07 12:34:56",
                "t": 1765100000,
            }
        }

        class Converter(FakeConverter):
            @staticmethod
            def timestamp(value, present=True):
                if isinstance(value, str):
                    return None, "timezone_naive_unverified"
                return None, "numeric_unit_unverified"

        source_review.increment_path_observations(
            record, "logs", ("d.dt", "d.t"), group, Converter,
            classify_timestamp=True,
        )
        summary = source_review.serialize_path_group(group)
        encoded = json.dumps(summary, sort_keys=True)

        self.assertEqual(summary["rowsWithAnyCandidate"]["logs"], 1)
        self.assertEqual(summary["paths"]["d.dt"]["logs"]["valueTypes"], {"string": 1})
        self.assertEqual(
            summary["paths"]["d.dt"]["logs"]["timestampStates"],
            {"timezone_naive_unverified": 1},
        )
        self.assertEqual(
            summary["paths"]["d.t"]["logs"]["timestampStates"],
            {"numeric_unit_unverified": 1},
        )
        self.assertNotIn("2026-12-07", encoded)
        self.assertNotIn("1765100000", encoded)

    def test_skill_stats_merge_counters_without_copying_raw_names(self):
        left = source_review.new_skill_stats()
        right = source_review.new_skill_stats()
        left["knownNameOccurrences"] = 2
        left["knownNames"].add("private-known-name")
        left["costCategories"].update({"number_zero": 2})
        right["knownNameOccurrences"] = 1
        right["knownNames"].add("another-private-known-name")
        right["costCategories"].update({"number_nonzero": 1})

        merged = source_review.merge_skill_stats({"logs": left, "matches": right})
        serialized = source_review.serialize_skill_stats(merged)
        encoded = json.dumps(serialized, sort_keys=True)

        self.assertEqual(merged["knownNameOccurrences"], 3)
        self.assertEqual(serialized["uniqueKnownNames"], 2)
        self.assertEqual(serialized["costCategories"], {
            "number_nonzero": 1,
            "number_zero": 2,
        })
        self.assertNotIn("private-known-name", encoded)
        self.assertNotIn("another-private-known-name", encoded)


if __name__ == "__main__":
    unittest.main()
