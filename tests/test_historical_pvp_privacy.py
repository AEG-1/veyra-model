from __future__ import annotations

import json
from contextlib import redirect_stderr, redirect_stdout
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
        real_sha256_file = privacy.sha256_file

        def pinned_manifest_hash(path: Path) -> str:
            if Path(path).name == "manifest.json":
                return privacy.PINNED_MANIFEST_SHA256
            return real_sha256_file(path)

        with patch.object(privacy, "sha256_file", side_effect=pinned_manifest_hash):
            return privacy.audit_raw_privacy(root)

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
            stdout = StringIO()
            argv = [
                "audit_raw_privacy.py",
                "--artifact-dir", str(root),
                "--output", str(output),
            ]
            real_sha256_file = privacy.sha256_file

            def pinned_manifest_hash(path: Path) -> str:
                if Path(path).name == "manifest.json":
                    return privacy.PINNED_MANIFEST_SHA256
                return real_sha256_file(path)

            with patch.object(privacy, "sha256_file", side_effect=pinned_manifest_hash), \
                 patch("sys.argv", argv), redirect_stdout(stdout):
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
            self.assertEqual(result["source_run_id"], privacy.PINNED_SOURCE_RUN_ID)
            self.assertEqual(result["source_head_sha"], privacy.PINNED_SOURCE_HEAD_SHA)

    def test_detects_camelcase_credentials_personal_fields_and_url_query_tokens(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "match_summary",
                "d": {
                    "authToken": "camelcase-secret-value",
                    "url": "https://example.invalid/item?token=url-secret-value",
                    "displayName": "private display label",
                    "emailAddress": "",
                    "userEmail": "",
                    "contactEmail": "",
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
            self.assertIn("personal_data_field", receipt)
            for forbidden in (
                "camelcase-secret-value", "url-secret-value", "private display label",
                "555-0101", "192.0.2.55",
            ):
                self.assertNotIn(forbidden, receipt)

    def test_blocks_high_signal_dob_government_id_and_private_key_aliases(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "match_summary",
                "d": {
                    "dob": "1978-03-14",
                    "dateOfBirth": "1978-03-14",
                    "ssn": "123-45-6789",
                    "passportNumber": "P-FAKE-90871",
                    "driversLicenseNumber": "D-FAKE-44192",
                    "bankAccountNumber": "000123456789",
                    "privateKey": "FAKE-PRIVATE-KEY-MATERIAL-DO-NOT-EMIT",
                    "ssh_key": "FAKE-SSH-KEY-MATERIAL-DO-NOT-EMIT",
                    "signingKey": "FAKE-SIGNING-KEY-MATERIAL-DO-NOT-EMIT",
                    "recoveryCode": "FAKE-RECOVERY-CODE-DO-NOT-EMIT",
                    "note": "private_key=FAKE-ASSIGNED-KEY-DO-NOT-EMIT",
                },
            }
            root = self.build_artifact(
                Path(directory) / "artifact", logs_json=json.dumps(raw)
            )
            result = self.audit_fixture(root)
            receipt = json.dumps(result, sort_keys=True)

            self.assertEqual(
                result["status"],
                "BLOCKED_CREDENTIAL_LIKE_FIELDS_OR_VALUES_PRESENT",
            )
            self.assertGreaterEqual(result["personal_data_like_occurrences"], 6)
            self.assertGreaterEqual(result["credential_like_occurrences"], 5)
            categories = {finding["category"] for finding in result["field_key_findings"]}
            self.assertIn("personal_data_field", categories)
            self.assertIn("credential_like_field", categories)
            self.assertIn("dynamic_identifier_key", categories)
            for forbidden in (
                "dob", "dateOfBirth", "ssn", "passportNumber",
                "driversLicenseNumber", "bankAccountNumber",
                "privateKey", "ssh_key", "signingKey", "recoveryCode",
                "1978-03-14", "123-45-6789", "P-FAKE-90871",
                "D-FAKE-44192", "000123456789",
                "FAKE-PRIVATE-KEY-MATERIAL-DO-NOT-EMIT",
                "FAKE-SSH-KEY-MATERIAL-DO-NOT-EMIT",
                "FAKE-SIGNING-KEY-MATERIAL-DO-NOT-EMIT",
                "FAKE-RECOVERY-CODE-DO-NOT-EMIT",
                "FAKE-ASSIGNED-KEY-DO-NOT-EMIT",
            ):
                self.assertNotIn(forbidden, receipt)
            self.assertIn("{redacted_key}", receipt)
            self.assertFalse(result["raw_values_emitted"])
            self.assertEqual(
                result["public_release_decision"],
                "NOT_AUTHORIZED_BY_AUTOMATED_SCAN",
            )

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

    def test_detects_ipv4_and_ipv6_addresses_but_not_colon_separated_values(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "match_summary",
                "d": {
                    "note": (
                        "Client addresses: 198.51.100.42 and "
                        "2001:db8:85a3::8a2e:370:7334; "
                        "time 12:34:56; MAC 00:11:22:33:44:55"
                    ),
                },
            }
            root = self.build_artifact(
                Path(directory) / "artifact", logs_json=json.dumps(raw)
            )
            result = self.audit_fixture(root)
            receipt = json.dumps(result, sort_keys=True)

            self.assertEqual(result["personal_data_like_occurrences"], 2)
            self.assertIn("ipv4_address_pattern", receipt)
            self.assertIn("ipv6_address_pattern", receipt)
            self.assertNotIn("198.51.100.42", receipt)
            self.assertNotIn("2001:db8:85a3::8a2e:370:7334", receipt)
            self.assertNotIn("12:34:56", receipt)
            self.assertNotIn("00:11:22:33:44:55", receipt)
            self.assertEqual(
                result["public_release_decision"],
                "NOT_AUTHORIZED_BY_AUTOMATED_SCAN",
            )

    def test_classifies_viewer_me_and_contextual_ids_without_values(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = {
                "type": "match_summary",
                "d": {
                    "me": {"name": "ViewerPrivateName", "key": "viewer-private-key", "id": 123456789},
                    "actor": {"id": 234567891},
                    "target": {"id": "target-private-id"},
                    "team": {"id": 345678912},
                    "players": [{"id": 456789123}],
                    "unrelated": {"id": 567891234},
                },
            }
            root = self.build_artifact(Path(directory) / "artifact", logs_json=json.dumps(raw))
            result = self.audit_fixture(root)
            receipt = json.dumps(result, sort_keys=True)

            self.assertGreater(result["identifier_or_participant_occurrences"], 0)
            for expected_path in ("d.me.name", "d.me.key", "d.me.id", "d.actor.id",
                                  "d.target.id", "d.team.id", "d.players[].id"):
                self.assertIn(expected_path, receipt)
            self.assertNotIn("d.unrelated.id", receipt)
            for forbidden in (
                "ViewerPrivateName", "viewer-private-key", "123456789",
                "234567891", "target-private-id", "345678912", "456789123", "567891234",
            ):
                self.assertNotIn(forbidden, receipt)

    def test_participant_context_matches_exact_segments_not_substrings(self):
        for positive in (
            "d.me.id",
            "d.actor.id",
            "d.target.id",
            "d.team.id",
            "d.viewer.id",
            "d.teams.ally.players_by_num[].id",
            "d.players[].id",
            "d.roster{}.id",
            "d.players_by_num{}.id",
        ):
            with self.subTest(path=positive):
                self.assertEqual(
                    privacy.key_category("id", positive),
                    "participant_identifier",
                )

        for positive in (
            "d.viewer.name",
            "d.roster{}.name",
            "d.players_by_num{}.name",
        ):
            with self.subTest(path=positive):
                self.assertEqual(
                    privacy.key_category("name", positive),
                    "participant_label_or_identifier",
                )

        for negative in (
            "d.metadata.id",
            "d.some_metadata.id",
            "d.details.metadata.id",
            "d.details.some_metadata.id",
            "d.metadata{}.id",
            "d.some_metadata{}.id",
        ):
            with self.subTest(path=negative):
                self.assertIsNone(privacy.key_category("id", negative))

    def test_reports_all_field_key_findings_without_silent_truncation(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.build_artifact(Path(directory) / "artifact")

            def add_many_sanitized_findings(value, *, family, path, key_counts, pattern_counts):
                for index in range(101):
                    key_counts[(family, f"d.field_{index}", "identifier_field")] += 1

            with patch.object(privacy, "audit_value_tree", side_effect=add_many_sanitized_findings):
                result = self.audit_fixture(root)

            self.assertGreater(len(result["field_key_findings"]), 500)
            self.assertEqual(result["field_key_finding_count"], len(result["field_key_findings"]))
            self.assertFalse(result["field_key_findings_truncated"])
            self.assertEqual(result["public_release_decision"], "NOT_AUTHORIZED_BY_AUTOMATED_SCAN")

    def test_cli_rejects_non_pinned_manifest_without_writing_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            root = self.build_artifact(Path(directory) / "artifact")
            output = Path(directory) / "privacy-review.json"
            stderr = StringIO()
            argv = ["audit_raw_privacy.py", "--artifact-dir", str(root), "--output", str(output)]
            with patch("sys.argv", argv), redirect_stdout(StringIO()), redirect_stderr(stderr):
                self.assertEqual(privacy.main(), 1)
            self.assertIn("Manifest SHA-256 differs from the pinned report receipt", stderr.getvalue())
            self.assertFalse(output.exists())

    def test_cli_rejects_identity_override_arguments(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "privacy-review.json"
            argv = [
                "audit_raw_privacy.py", "--artifact-dir", str(directory),
                "--output", str(output),
                "--source-run-id", "1",
                "--source-head-sha", "b" * 40,
                "--expected-manifest-sha256", "c" * 64,
            ]
            stderr = StringIO()
            with patch("sys.argv", argv), redirect_stderr(stderr):
                with self.assertRaises(SystemExit) as raised:
                    privacy.main()
            self.assertEqual(raised.exception.code, 2)
            self.assertIn("unrecognized arguments", stderr.getvalue())
            self.assertFalse(output.exists())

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
