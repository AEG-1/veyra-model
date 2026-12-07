import importlib.util
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

MODULE_PATH = Path(__file__).parents[1] / "scripts" / "audit_historical_pvp_schema.py"
spec = importlib.util.spec_from_file_location("audit_historical_pvp_schema", MODULE_PATH)
audit = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(audit)


class SchemaAuditTests(unittest.TestCase):
    def test_sensitive_field_names_are_redacted(self):
        self.assertEqual(audit.safe_component("user_id"), "<private-field>")
        self.assertEqual(audit.safe_component("csrf_token"), "<private-field>")
        self.assertEqual(audit.safe_component("skills"), "<private-field>")
        self.assertEqual(audit.safe_component("details"), "details")

    def test_shape_classifier_reports_only_rule_names(self):
        value = {"details": {}, "id": 12, "email": "not-for-report@example.invalid"}
        self.assertEqual(audit.classify_object_shape(value), "shape:details_with_log_identity")

    def test_known_discriminator_is_a_safe_label(self):
        value = {"record_type": "combat-log"}
        self.assertEqual(audit.classify_object_shape(value), "explicit:record_type")
        stats = audit.inspect_sample([(1, json.dumps(value).encode())])
        rendered = json.dumps(audit.serialize_stats(stats))
        self.assertIn("combat_log", rendered)
        self.assertNotIn("not-for-report", rendered)

    def test_nested_private_values_never_enter_structural_report(self):
        value = {
            "payload": {
                "details": {"kind": "attack"},
                "viewer": {"user_id": 123456, "skills": [{"name": "private-skill"}]},
                "timestamp": "2026-11-02T00:00:00Z",
            }
        }
        stats = audit.inspect_sample([(9, json.dumps(value).encode())])
        rendered = json.dumps(audit.serialize_stats(stats))
        self.assertNotIn("123456", rendered)
        self.assertNotIn("private-skill", rendered)
        self.assertNotIn("2026-11-02", rendered)
        self.assertIn("payload", rendered)
        self.assertIn("timestamp", rendered)
        self.assertIn("<private-field>", rendered)

    def test_reservoir_is_deterministic_and_bounded(self):
        rows = [f'{{"row":{i}}}\n'.encode() for i in range(1000)]
        first = audit.reservoir_sample(rows, 24, 1234)
        second = audit.reservoir_sample(rows, 24, 1234)
        self.assertEqual(first, second)
        self.assertEqual(len(first[0]), 24)
        self.assertEqual(first[1], 1000)
        self.assertEqual(first[2], 0)

    def test_archive_audit_checks_crc_and_emits_no_source_values(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive_path = root / "small.zip"
            output = root / "out"
            row = '{"record_type":"combat_log","details":{"kind":"attack"},"email":"secret@example.invalid"}\n'
            with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                zf.writestr("shard-1.ndjson", row)
            original_size = audit.EXPECTED_COMPRESSED_BYTES
            original_hash = audit.EXPECTED_SHA256
            original_expanded = audit.EXPECTED_EXPANDED_BYTES
            original_shards = audit.EXPECTED_SHARDS
            try:
                audit.EXPECTED_COMPRESSED_BYTES = archive_path.stat().st_size
                audit.EXPECTED_SHA256 = audit.sha256_file(archive_path)
                audit.EXPECTED_EXPANDED_BYTES = len(row.encode())
                audit.EXPECTED_SHARDS = 1
                report = audit.audit_archive(archive_path, output, samples_per_shard=4)
                rendered = (output / "schema-audit.md").read_text()
                self.assertEqual(report["audit"]["zip_members_read_to_eof"], 1)
                self.assertEqual(report["audit"]["actual_samples"], 1)
                self.assertIn("combat_log", rendered)
                self.assertNotIn("secret@example.invalid", rendered)
            finally:
                audit.EXPECTED_COMPRESSED_BYTES = original_size
                audit.EXPECTED_SHA256 = original_hash
                audit.EXPECTED_EXPANDED_BYTES = original_expanded
                audit.EXPECTED_SHARDS = original_shards


if __name__ == "__main__":
    unittest.main()
