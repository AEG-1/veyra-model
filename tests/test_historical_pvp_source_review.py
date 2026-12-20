from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
import tempfile
import unittest
import zipfile
from collections import Counter
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "historical_pvp_corpus" / "review_pinned_source_content.py"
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
    def test_source_archive_pin_is_full_sha256_and_one_off_review_is_retired(self):
        workflow_path = ROOT / ".github" / "workflows" / "verify-historical-pvp-lineage.yml"
        workflow = workflow_path.read_text(encoding="utf-8")
        source = SCRIPT.read_text(encoding="utf-8")
        digest = source_review.EXPECTED_ARCHIVE_SHA256

        self.assertEqual(len(digest), 64)
        self.assertEqual(len(bytes.fromhex(digest)), 32)
        self.assertEqual(
            digest,
            "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053",
        )
        self.assertEqual(source_review.EXPECTED_COMPRESSED_BYTES, 502_170_934)
        self.assertIn(f'EXPECTED_ARCHIVE_SHA256 = "{digest}"', source)
        self.assertIn(
            f"EXPECTED_COMPRESSED_BYTES = {source_review.EXPECTED_COMPRESSED_BYTES:,}".replace(",", "_"),
            source,
        )
        self.assertNotIn("source-content-review:", workflow)
        self.assertIn("workflow_dispatch:", workflow)
        self.assertIn("if: github.event_name == 'workflow_dispatch'", workflow)
        self.assertNotIn("source-content-review:", workflow)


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

        current_privacy_auditor = (
            ROOT / "scripts" / "historical_pvp_corpus" / "audit_raw_privacy.py"
        )
        self.assertEqual(
            source_review.git_blob_sha1(current_privacy_auditor),
            source_review.EXPECTED_PRIVACY_AUDITOR_GIT_BLOB_SHA1,
        )

    def test_git_blob_sha1_matches_git_object_identity(self):
        payload = b"pinned converter fixture"
        with tempfile.NamedTemporaryFile() as stream:
            stream.write(payload)
            stream.flush()
            expected = hashlib.sha1(
                f"blob {len(payload)}\0".encode("ascii") + payload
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



class SourceReviewArchiveIntegrationTests(unittest.TestCase):
    def test_keyed_player_maps_expand_values_without_emitting_identifiers(self):
        record = {
            "d": {
                "teams": {
                    "ally": {
                        "players_by_num": {
                            "private-player-key-123": {
                                "skills": [{"name": "Private Unknown Skill", "id": "secret-skill-id"}]
                            },
                            "another-private-player-key": {"skills": []},
                        }
                    }
                }
            }
        }
        present, values = source_review.values_at_path(
            record, "d.teams.ally.players_by_num{}.skills"
        )
        self.assertTrue(present)
        self.assertEqual(len(values), 2)
        self.assertEqual(values[0][0]["name"], "Private Unknown Skill")
        self.assertEqual(values[1], [])

    def test_streamed_source_archive_receipt_contains_aggregates_only(self):
        class Converter(FakeConverter):
            PARSER_VERSION = "synthetic-test-parser"
            TIMESTAMP_COVERAGE_PATHS = ("d.dt",)
            CURSOR_PATHS = ("d.logId",)
            SOURCE_PATHS = ("d.src",)
            VERSION_PATHS = ("d.ver",)
            MATCH_MODE_PATHS = ("d.mode",)

            @staticmethod
            def parse_json_strict(text):
                return json.loads(text)

            @staticmethod
            def classify(record):
                return "matches", "match_summary", "explicit:type"

            @staticmethod
            def perspective_bucket(record):
                return "unknown"

            @staticmethod
            def context_value_label(record, paths):
                if paths == Converter.VERSION_PATHS:
                    return record.get("d", {}).get("ver", "absent")
                if paths == Converter.MATCH_MODE_PATHS:
                    return record.get("d", {}).get("mode", "absent")
                return "unknown"

            @staticmethod
            def timestamp(value, present=True):
                if not present:
                    return None, "absent"
                if isinstance(value, str):
                    return None, "timezone_naive_unverified"
                return None, "numeric_unit_unverified"

            @staticmethod
            def get_path_observation(record, path):
                present, values = source_review.values_at_path(record, path)
                if not present:
                    return False, None
                return True, values[0] if len(values) == 1 else values

        class PrivacyAuditor:
            @staticmethod
            def audit_value_tree(record, *, family, path, key_counts, pattern_counts):
                return None

        record = {
            "type": "match_summary",
            "d": {
                "ver": "0.5.3.0",
                "mode": "solo",
                "dt": "2026-12-07 10:00:00",
                "logId": "private-log-cursor-123",
                "src": "private-source-path",
                "skills": [{
                    "name": "Frost Bolt",
                    "id": "private-skill-id-987",
                    "cost": 0,
                    "full": False,
                    "target": ["enemy"],
                    "mult": 1.25,
                }],
                "teams": {
                    "ally": {
                        "players_by_num": {
                            "private-player-map-key": {
                                "skills": [{
                                    "name": "Unknown Private Skill",
                                    "id": "private-player-skill-id",
                                }]
                            }
                        }
                    }
                },
            },
        }
        line = (json.dumps(record, separators=(",", ":")) + "\n").encode("utf-8")

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive_path = root / "fixture.zip"
            output_path = root / "review.json"
            with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                archive.writestr("shard-000.ndjson", line)

            archive_sha = hashlib.sha256(archive_path.read_bytes()).hexdigest()
            expected_rows = {
                family: (1 if family == "matches" else 0)
                for family in source_review.FAMILIES
            }
            with (
                patch.object(source_review, "EXPECTED_COMPRESSED_BYTES", archive_path.stat().st_size),
                patch.object(source_review, "EXPECTED_ARCHIVE_SHA256", archive_sha),
                patch.object(source_review, "EXPECTED_EXPANDED_BYTES", len(line)),
                patch.object(source_review, "EXPECTED_MEMBERS", 1),
                patch.object(source_review, "EXPECTED_SHARDS", 1),
                patch.object(source_review, "EXPECTED_FAMILY_ROWS", expected_rows),
            ):
                receipt = source_review.review_archive(
                    archive_path,
                    output_path,
                    Converter,
                    PrivacyAuditor,
                    {"skills": {"frost bolt": {}}, "kits": {}},
                )

            encoded = output_path.read_text(encoding="utf-8")
            self.assertTrue(receipt["acceptance"]["sourceArchiveStructureAndCountsReconciled"])
            self.assertEqual(receipt["archive"]["validRows"], 1)
            self.assertEqual(receipt["familyCounts"]["matches"], 1)
            self.assertFalse(receipt["skills"]["reference"]["rawSkillNamesEmitted"])
            self.assertFalse(receipt["skills"]["reference"]["rawSkillIdsEmitted"])

            known_path = receipt["skills"]["bySourcePath"]["d.skills"]
            self.assertEqual(known_path["knownNameOccurrences"], 1)
            self.assertEqual(known_path["uniqueKnownNames"], 1)
            player_path = "d.teams.ally.players_by_num{}.skills"
            player_stats = receipt["skills"]["bySourcePath"][player_path]
            self.assertEqual(player_stats["unrecognizedNameOccurrences"], 1)
            self.assertEqual(player_stats["uniqueUnrecognizedNames"], 1)

            for forbidden in (
                "Frost Bolt", "Unknown Private Skill", "private-skill-id-987",
                "private-player-map-key", "private-player-skill-id",
                "private-log-cursor-123", "private-source-path", "2026-12-07",
                "1.25",
            ):
                self.assertNotIn(forbidden, encoded)

            self.assertFalse(receipt["acceptance"]["isPhase2Acceptance"])
            self.assertFalse(receipt["acceptance"]["isPublicationAuthorization"])


if __name__ == "__main__":
    unittest.main()
