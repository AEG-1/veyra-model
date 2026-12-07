from __future__ import annotations

import json
from contextlib import redirect_stdout
from io import StringIO
from unittest.mock import patch
from pathlib import Path
import sys
import tempfile
import unittest

import pyarrow as pa
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))
import audit_raw_privacy as privacy


SCHEMA = pa.schema([
    ("original_json", pa.string()),
    ("event_timestamp_raw", pa.string()),
    ("event_timestamp_raw_json", pa.string()),
    ("version_raw", pa.string()),
    ("version_value_json", pa.string()),
])


class AuditRawPrivacyTests(unittest.TestCase):
    def build_artifact(
        self, root: Path, *, logs_json: str | None = None,
        drop_column: str | None = None,
    ) -> Path:
        root.mkdir(parents=True, exist_ok=True)
        parquet_meta = {}
        counts = {family: 1 for family in privacy.FAMILIES}
        for family in privacy.FAMILIES:
            if family == "logs":
                original = logs_json or json.dumps({
                    "type": "log",
                    "d": {
                        "ver": "0.5.3.0",
                        "dt": "2026-11-01 12:00:00",
                    },
                })
            else:
                original = json.dumps({"type": family, "d": {"ver": "0.5.3.0"}})
            rows = [{
                "original_json": original,
                "event_timestamp_raw": None,
                "event_timestamp_raw_json": None,
                "version_raw": "0.5.3.0",
                "version_value_json": '"0.5.3.0"',
            }]
            schema = pa.schema([field for field in SCHEMA if field.name != drop_column])
            if drop_column:
                rows[0].pop(drop_column, None)
            table = pa.Table.from_pylist(rows, schema=schema)
            path = root / f"{family}.parquet"
            pq.write_table(table, path, compression="zstd")
            parquet_meta[family] = {
                "path": path.name,
                "rows": 1,
                "bytes": path.stat().st_size,
                "sha256": privacy.sha256_file(path),
                "compression": "ZSTD",
            }
        manifest = {
            "archive": {"sha256": privacy.PINNED_ARCHIVE_SHA256},
            "totals": {"valid_rows": 5, "family_counts": counts},
            "parquet": parquet_meta,
        }
        (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        return root

    def audit_fixture(self, root: Path) -> dict:
        return privacy.audit_raw_privacy(root, expected_manifest_sha256=None)

    def test_detects_identity_credential_and_personal_data_without_emitting_values(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "match_summary",
                "d": {
                    "matchId": "opaque-match-value-771",
                    "sessionId": "opaque-session-value-992",
                    "myKey": "self-actor-key-123",
                    "email": "person@example.invalid",
                    "authorization": "Bearer never-print-this-credential-value",
                    "token": "single-token-must-not-be-published",
                    "opp": "private-opponent-label",
                    "roster": {
                        "PrivateMapKeyValue": {
                            "name": "PrivatePlayerName",
                            "raw": {
                                "username": "PrivateUsername",
                                "key": "PrivateRosterKey",
                            },
                        }
                    },
                    "url": "https://example.invalid/private?token=not-to-be-printed",
                },
            }
            root = self.build_artifact(Path(directory) / "artifact", logs_json=json.dumps(raw))
            result = self.audit_fixture(root)
            receipt = json.dumps(result, sort_keys=True)

            self.assertEqual(result["rows_scanned"], 5)
            self.assertEqual(result["status"], "BLOCKED_CREDENTIAL_LIKE_FIELDS_OR_VALUES_PRESENT")
            self.assertGreater(result["credential_like_occurrences"], 0)
            self.assertGreater(result["personal_data_like_occurrences"], 0)
            self.assertGreater(result["identifier_or_participant_occurrences"], 0)
            self.assertFalse(result["raw_values_emitted"])
            self.assertEqual(result["public_release_decision"], "NOT_AUTHORIZED_BY_AUTOMATED_SCAN")
            for forbidden in (
                "opaque-match-value-771",
                "opaque-session-value-992",
                "self-actor-key-123",
                "person@example.invalid",
                "never-print-this-credential-value",
                "single-token-must-not-be-published",
                "private-opponent-label",
                "PrivatePlayerName",
                "PrivateUsername",
                "PrivateRosterKey",
                "PrivateMapKeyValue",
                "not-to-be-printed",
            ):
                self.assertNotIn(forbidden, receipt)
            self.assertIn("d.roster.{redacted_key}.name", receipt)
            self.assertIn("dynamic_identifier_key", receipt)

    def test_scans_clean_observational_rows_but_never_auto_authorizes_publication(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.build_artifact(Path(directory) / "artifact")
            result = self.audit_fixture(root)
            self.assertEqual(result["rows_scanned"], 5)
            self.assertEqual(result["credential_like_occurrences"], 0)
            self.assertEqual(result["personal_data_like_occurrences"], 0)
            self.assertEqual(result["identifier_or_participant_occurrences"], 0)
            self.assertEqual(
                result["status"],
                "NO_KNOWN_HIGH_RISK_PATTERN_DETECTED_HUMAN_REVIEW_REQUIRED",
            )
            self.assertEqual(result["public_release_decision"], "NOT_AUTHORIZED_BY_AUTOMATED_SCAN")

    def test_redacts_arbitrary_keys_under_unlisted_and_nested_map_parents(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "match_summary",
                "d": {
                    "unlisted_map": {
                        "private.person@example.invalid": {
                            "PrivateShortKey": "must-not-appear",
                        }
                    },
                    "list_map": [
                        {"AnotherPrivateParticipant": {"authToken": "must-not-appear-either"}}
                    ],
                },
            }
            root = self.build_artifact(Path(directory) / "artifact", logs_json=json.dumps(raw))
            receipt = json.dumps(self.audit_fixture(root), sort_keys=True)
            for forbidden in (
                "private.person@example.invalid",
                "PrivateShortKey",
                "must-not-appear",
                "AnotherPrivateParticipant",
                "must-not-appear-either",
            ):
                self.assertNotIn(forbidden, receipt)
            self.assertIn("{redacted_key}", receipt)

    def test_cli_stdout_never_emits_raw_identifier_or_participant_values(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "match_summary",
                "d": {
                    "unlisted_map": {
                        "private.participant@example.invalid": {
                            "PrivateShortKey": "PrivateRawValue",
                        }
                    },
                    "details": {
                        "actor": {"key": "actor-private-key", "name": "ActorPrivateName"},
                    },
                },
            }
            root = self.build_artifact(
                Path(directory) / "artifact", logs_json=json.dumps(raw)
            )
            output = Path(directory) / "privacy-review.json"
            expected_manifest = privacy.sha256_file(root / "manifest.json")
            stdout = StringIO()
            argv = [
                "audit_raw_privacy.py",
                "--artifact-dir", str(root),
                "--output", str(output),
                "--expected-manifest-sha256", expected_manifest,
            ]
            with patch("sys.argv", argv), redirect_stdout(stdout):
                self.assertEqual(privacy.main(), 0)

            emitted = stdout.getvalue() + output.read_text(encoding="utf-8")
            for forbidden in (
                "private.participant@example.invalid",
                "PrivateShortKey", "PrivateRawValue",
                "actor-private-key", "ActorPrivateName",
            ):
                self.assertNotIn(forbidden, emitted)
            result = json.loads(output.read_text(encoding="utf-8"))
            self.assertFalse(result["raw_values_emitted"])
            self.assertEqual(
                result["public_release_decision"],
                "NOT_AUTHORIZED_BY_AUTOMATED_SCAN",
            )

    def test_detects_camelcase_credentials_personal_fields_and_url_query_tokens(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "match_summary",
                "d": {
                    "authToken": "camelcase-secret-value",
                    "url": "https://example.invalid/item?token=url-secret-value",
                    "displayName": "private display label",
                    "phoneNumber": "555-0101",
                    "ipAddress": "192.0.2.55",
                },
            }
            root = self.build_artifact(Path(directory) / "artifact", logs_json=json.dumps(raw))
            result = self.audit_fixture(root)
            receipt = json.dumps(result, sort_keys=True)
            self.assertGreater(result["credential_like_occurrences"], 0)
            self.assertGreater(result["personal_data_like_occurrences"], 0)
            self.assertIn("url_query_credential_pattern", receipt)
            for forbidden in (
                "camelcase-secret-value", "url-secret-value", "private display label",
                "555-0101", "192.0.2.55",
            ):
                self.assertNotIn(forbidden, receipt)

    def test_detects_url_query_credential_without_other_credential_fields(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "match_summary",
                "d": {
                    "url": "https://example.invalid/watch?token=query-only-secret-value",
                },
            }
            root = self.build_artifact(Path(directory) / "artifact", logs_json=json.dumps(raw))
            result = self.audit_fixture(root)
            receipt = json.dumps(result, sort_keys=True)

            self.assertEqual(
                result["status"],
                "BLOCKED_CREDENTIAL_LIKE_FIELDS_OR_VALUES_PRESENT",
            )
            self.assertGreater(result["credential_like_occurrences"], 0)
            self.assertIn("url_query_credential_pattern", receipt)
            self.assertNotIn("query-only-secret-value", receipt)
            self.assertEqual(
                result["public_release_decision"],
                "NOT_AUTHORIZED_BY_AUTOMATED_SCAN",
            )

    def test_classifies_actor_target_turn_and_unit_identifiers_without_values(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "combat_log",
                "d": {
                    "details": {
                        "actor": {"key": "actor-secret-key", "name": "PrivateActorName"},
                        "target": {"key": "target-secret-key", "name": "PrivateTargetName"},
                    },
                    "turn": {"key": "turn-secret-key", "username": "PrivateTurnUser"},
                    "units": [{"key": "unit-secret-key", "name": "PrivateUnitName"}],
                    "teams": {
                        "PrivateTeamName": {"name": "PrivateTeamLabel"},
                        "ally": {
                            "players_by_num": {
                                "PrivateRosterMapName": {
                                    "key": "roster-secret-key",
                                    "username": "PrivateRosterUser",
                                }
                            }
                        }
                    },
                },
            }
            root = self.build_artifact(Path(directory) / "artifact", logs_json=json.dumps(raw))
            result = self.audit_fixture(root)
            receipt = json.dumps(result, sort_keys=True)

            self.assertGreater(result["identifier_or_participant_occurrences"], 0)
            for category in (
                "participant_identifier", "participant_label_or_identifier",
                "identifier_field",
            ):
                self.assertIn(category, receipt)
            for forbidden in (
                "actor-secret-key", "target-secret-key", "PrivateActorName",
                "PrivateTargetName", "turn-secret-key", "PrivateTurnUser",
                "unit-secret-key", "PrivateUnitName", "PrivateRosterMapName",
                "roster-secret-key", "PrivateRosterUser",
                "PrivateTeamName", "PrivateTeamLabel",
            ):
                self.assertNotIn(forbidden, receipt)
            self.assertIn("d.details.actor.key", receipt)
            self.assertIn("d.details.target.name", receipt)
            self.assertIn("d.turn.key", receipt)
            self.assertIn("d.units[].key", receipt)

    def test_detects_standalone_text_secret_assignment(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "match_summary",
                "d": {
                    "note": "ordinary diagnostic text token=secret-value",
                },
            }
            root = self.build_artifact(Path(directory) / "artifact", logs_json=json.dumps(raw))
            result = self.audit_fixture(root)
            receipt = json.dumps(result, sort_keys=True)

            self.assertGreater(result["credential_like_occurrences"], 0)
            self.assertIn("secret_assignment_pattern", receipt)
            self.assertNotIn("secret-value", receipt)
            self.assertEqual(
                result["public_release_decision"],
                "NOT_AUTHORIZED_BY_AUTOMATED_SCAN",
            )

    def test_rejects_missing_expected_raw_timestamp_or_version_column(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.build_artifact(
                Path(directory) / "artifact", drop_column="event_timestamp_raw"
            )
            with self.assertRaisesRegex(
                privacy.PrivacyAuditError, "expected raw columns are missing"
            ):
                self.audit_fixture(root)

    def test_rejects_malformed_original_json_without_writing_a_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.build_artifact(
                Path(directory) / "artifact", logs_json='{"type":"log","d":'
            )
            with self.assertRaisesRegex(
                privacy.PrivacyAuditError, "malformed original_json"
            ):
                self.audit_fixture(root)


if __name__ == "__main__":
    unittest.main()
