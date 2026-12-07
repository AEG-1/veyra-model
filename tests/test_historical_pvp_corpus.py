import importlib.util
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODULE = ROOT / "scripts" / "historical_pvp_corpus" / "convert.py"
spec = importlib.util.spec_from_file_location("veyra_historical_pvp_convert", MODULE)
convert = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = convert
spec.loader.exec_module(convert)

class ClassificationTests(unittest.TestCase):
    def test_explicit_family_tags(self):
        cases = [
            ({"type": "match_summary"}, ("matches", "match_summary", "explicit:type")),
            ({"record_type": "turn-snapshot"}, ("turns", "turn_snapshot", "explicit:record_type")),
            ({"family": "combat_log"}, ("logs", "combat_log", "explicit:family")),
            ({"type": "raw_state"}, ("raw", "raw_state", "explicit:type")),
            ({"type": "header"}, ("misc", "header", "explicit:type")),
        ]
        for record, expected in cases:
            with self.subTest(record=record):
                self.assertEqual(convert.classify(record), expected)

    def test_shape_classification_is_specific(self):
        self.assertEqual(convert.classify({"viewer": {}, "match": {}, "teams": {}, "me": {}})[0], "raw")
        self.assertEqual(convert.classify({"id": 1, "details": {}})[0], "logs")
        self.assertEqual(convert.classify({"turn_no": 3, "actor": "ally:1"})[0], "turns")
        self.assertEqual(convert.classify({"match_id": 7, "players": []})[0], "matches")
        self.assertEqual(convert.classify({"unknown": True})[0], "misc")
        self.assertEqual(convert.classify([])[1], "non_object_json")

    def test_timestamp_never_guesses_timezone_or_epoch_unit(self):
        self.assertEqual(convert.timestamp("2026-11-02T00:00:00Z"),
                         ("2026-11-02T00:00:00Z", "parsed_utc"))
        self.assertEqual(convert.timestamp("2026-11-02T00:00:00"),
                         (None, "timezone_naive_unverified"))
        self.assertEqual(convert.timestamp("1793577600"), (None, "numeric_unit_unverified"))
        self.assertEqual(convert.timestamp(None), (None, "absent"))

    def test_field_path_inventory(self):
        value = {"z": [{"b": 1}], "a": {"c": 2}}
        self.assertEqual(list(convert.field_paths(value)), ["a", "a.c", "z", "z[].b"])

    def test_strict_json_rejects_duplicate_keys_and_nonstandard_constants(self):
        with self.assertRaisesRegex(ValueError, "duplicate JSON object key"):
            convert.parse_json_strict('{"viewer":{"side":"attacker","side":"defender"}}')
        with self.assertRaisesRegex(ValueError, "non-standard JSON constant"):
            convert.parse_json_strict('{"cost":NaN}')

    def test_perspective_inventory_omits_account_identifiers(self):
        record = {"viewer": {"is_spectator": True, "side": "attacking",
            "can_toggle_auto": False, "is_party_leader": True, "user_id": "private-id"},
            "me": {"side": "spectator"}}
        presence, values, types = convert.perspective_inventory(record)
        self.assertIn("viewer.is_spectator", presence)
        self.assertIn('viewer.side="attacking"', values)
        self.assertIn("viewer.is_spectator=boolean", types)
        self.assertNotIn("viewer.user_id", presence)
        self.assertFalse(any("private-id" in key for key in values))

    def test_path_presence_distinguishes_missing_from_explicit_null(self):
        record = {"viewer": {"side": None}}
        self.assertEqual(convert.get_path_observation(record, "viewer.side"), (True, None))
        self.assertEqual(convert.get_path_observation(record, "viewer.role"), (False, None))
        self.assertEqual(convert.get_path_observation(record, "missing.side"), (False, None))

    def test_preferred_timestamp_and_version_fields_do_not_fall_through(self):
        fallback = "2026-11-02T00:00:00Z"
        for value, expected_status in (
            (None, "explicit_null"),
            ("", "empty_string"),
            (False, "boolean_unusable"),
            (0, "numeric_unit_unverified"),
        ):
            with self.subTest(value=value):
                path, present, observed = convert.first_path_observation(
                    {"timestamp": value, "created_at": fallback}, convert.TIMESTAMP_PATHS
                )
                self.assertEqual((path, present, observed), ("timestamp", True, value))
                self.assertEqual(convert.timestamp(observed, present=present)[1], expected_status)

        path, present, observed = convert.first_path_observation(
            {"version": None, "build_version": "0.5.2.0"}, convert.VERSION_PATHS
        )
        self.assertEqual((path, present, observed), ("version", True, None))
        self.assertEqual(convert.evidence_value_state(observed, present=present), "explicit_null")

    def test_perspective_inventory_preserves_null_empty_false_and_zero(self):
        record = {"viewer": {
            "is_spectator": None, "side": "", "can_toggle_auto": False, "is_party_leader": 0
        }}
        presence, values, types = convert.perspective_inventory(record)
        self.assertEqual(set(presence), {
            "viewer.is_spectator", "viewer.side", "viewer.can_toggle_auto", "viewer.is_party_leader"
        })
        self.assertIn("viewer.is_spectator=null", values)
        self.assertIn('viewer.side=""', values)
        self.assertIn("viewer.can_toggle_auto=false", values)
        self.assertIn("viewer.is_party_leader=0", values)
        self.assertIn("viewer.is_spectator=null", types)
        self.assertIn("viewer.side=string", types)
        self.assertIn("viewer.can_toggle_auto=boolean", types)
        self.assertIn("viewer.is_party_leader=number", types)

    def test_archive_hash_mismatch_stops_before_output(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / "tiny.zip"
            with zipfile.ZipFile(archive, "w") as output:
                output.writestr("one.ndjson", "{}\n")
            with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
                convert.convert_archive(archive, root / "out", expected_sha256="0" * 64,
                    expected_compressed_bytes=None, expected_uncompressed_bytes=None, expected_shards=None)
            self.assertFalse((root / "out").exists())

    def test_zip_crc_corruption_is_detected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            good, bad = root / "good.zip", root / "bad.zip"
            with zipfile.ZipFile(good, "w", compression=zipfile.ZIP_STORED) as output:
                output.writestr("one.ndjson", '{"type":"header"}\n')
            data = bytearray(good.read_bytes())
            with zipfile.ZipFile(good) as archive:
                info = archive.getinfo("one.ndjson")
                with good.open("rb") as stream:
                    stream.seek(info.header_offset)
                    local = stream.read(30)
                start = info.header_offset + 30 + int.from_bytes(local[26:28], "little") + int.from_bytes(local[28:30], "little")
            data[start] ^= 1
            bad.write_bytes(data)
            with zipfile.ZipFile(bad) as archive:
                with self.assertRaises(zipfile.BadZipFile):
                    archive.read("one.ndjson")

class ParquetIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            import pyarrow  # noqa: F401
            import pyarrow.parquet  # noqa: F401
        except ImportError:
            raise unittest.SkipTest("pyarrow is installed in CI; unavailable in this local environment")

    def test_duplicate_member_names_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive_path = root / "duplicate-members.zip"
            with self.assertWarnsRegex(UserWarning, "Duplicate name"):
                with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as output:
                    output.writestr("same-shard.ndjson", '{"type":"header"}' + chr(10))
                    output.writestr("same-shard.ndjson", '{"type":"match_summary","match_id":7}' + chr(10))
            with zipfile.ZipFile(archive_path) as archive:
                expanded = sum(item.file_size for item in archive.infolist())
            digest = convert.sha256_file(archive_path)
            with self.assertRaisesRegex(ValueError, "Duplicate ZIP member filenames are ambiguous"):
                convert.convert_archive(
                    archive_path, root / "out",
                    expected_sha256=digest,
                    expected_compressed_bytes=archive_path.stat().st_size,
                    expected_uncompressed_bytes=expanded,
                    expected_shards=2,
                )
            self.assertFalse((root / "out").exists())

    def test_conversion_preserves_missing_null_empty_false_and_zero(self):
        import pyarrow.parquet as pq
        records = [
            {"type": "header", "timestamp": None, "created_at": "2026-11-02T00:00:00Z",
             "version": False, "build_version": "0.5.2.0",
             "viewer": {"is_spectator": None, "side": "", "can_toggle_auto": False, "is_party_leader": 0}},
            {"type": "header", "timestamp": "", "version": ""},
            {"type": "header", "timestamp": 0, "version": 0},
            {"type": "header", "timestamp": False, "version": False},
            {"type": "header"},
        ]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive_path = root / "presence.zip"
            with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as output:
                output.writestr("presence.ndjson",
                    "\\n".join(json.dumps(row, separators=(",", ":")) for row in records) + "\\n")
            with zipfile.ZipFile(archive_path) as archive:
                expanded = sum(item.file_size for item in archive.infolist())
            digest = convert.sha256_file(archive_path)
            output_dir = root / "out"
            manifest = convert.convert_archive(
                archive_path, output_dir, expected_sha256=digest,
                expected_compressed_bytes=archive_path.stat().st_size,
                expected_uncompressed_bytes=expanded, expected_shards=1,
            )
            rows = pq.read_table(output_dir / "misc.parquet").to_pylist()
            self.assertEqual(len(rows), 5)

            explicit_null = rows[0]
            self.assertTrue(explicit_null["event_timestamp_present"])
            self.assertEqual(explicit_null["event_timestamp_path"], "timestamp")
            self.assertEqual(explicit_null["event_timestamp_raw_type"], "null")
            self.assertEqual(explicit_null["event_timestamp_raw_json"], "null")
            self.assertIsNone(explicit_null["event_timestamp_raw"])
            self.assertEqual(explicit_null["timestamp_parse_status"], "explicit_null")
            self.assertTrue(explicit_null["version_present"])
            self.assertEqual(explicit_null["version_path"], "version")
            self.assertEqual(explicit_null["version_raw_type"], "boolean")
            self.assertEqual(explicit_null["version_value_json"], "false")
            self.assertIsNone(explicit_null["version_raw"])

            empty = rows[1]
            self.assertEqual(empty["event_timestamp_raw_type"], "string")
            self.assertEqual(empty["event_timestamp_raw_json"], '""')
            self.assertEqual(empty["timestamp_parse_status"], "empty_string")
            self.assertEqual(empty["version_value_json"], '""')
            self.assertEqual(empty["version_raw"], "")

            zero = rows[2]
            self.assertEqual(zero["event_timestamp_raw_type"], "number")
            self.assertEqual(zero["event_timestamp_raw_json"], "0")
            self.assertEqual(zero["timestamp_parse_status"], "numeric_unit_unverified")
            self.assertEqual(zero["version_value_json"], "0")
            self.assertEqual(zero["version_raw"], "0")

            false_value = rows[3]
            self.assertEqual(false_value["event_timestamp_raw_type"], "boolean")
            self.assertEqual(false_value["event_timestamp_raw_json"], "false")
            self.assertEqual(false_value["timestamp_parse_status"], "boolean_unusable")
            self.assertEqual(false_value["version_raw_type"], "boolean")
            self.assertEqual(false_value["version_value_json"], "false")

            absent = rows[4]
            self.assertFalse(absent["event_timestamp_present"])
            self.assertEqual(absent["event_timestamp_raw_type"], "missing")
            self.assertIsNone(absent["event_timestamp_raw_json"])
            self.assertEqual(absent["timestamp_parse_status"], "absent")
            self.assertFalse(absent["version_present"])
            self.assertEqual(absent["version_raw_type"], "missing")

            family = manifest["families"]["misc"]
            self.assertIn("timestamp: null:explicit_null:explicit_null".replace(" ", ""), family["timestamp_observations"])
            self.assertTrue(any(key.startswith("version:boolean:boolean") for key in family["version_observations"]))
            self.assertIn("viewer.is_spectator", family["perspective_field_presence"])
            self.assertIn("viewer.is_spectator=null", family["perspective_value_counts"])
            self.assertIn("viewer.can_toggle_auto=false", family["perspective_value_counts"])
            self.assertIn("viewer.is_party_leader=number", family["perspective_value_types"])
            self.assertIn("Field-presence observations", (output_dir / "coverage_report.md").read_text())

    def test_conversion_lineage_crc_families_zstd_and_determinism(self):
        import pyarrow.parquet as pq
        records_a = [
            {"type": "header", "version": "0.5.3.0", "timestamp": "2026-11-02T00:00:00Z"},
            {"type": "match_summary", "match_id": 7, "version": "0.5.2.0",
             "started_at": "2026-11-02T00:01:00Z", "players": []},
        ]
        records_b = [
            {"type": "turn_snapshot", "turn_no": 1, "match_id": 7},
            {"type": "combat_log", "id": 2, "details": {"kind": "attack"},
             "timestamp": "2026-11-02T00:02:00Z"},
            {"viewer": {"is_spectator": True}, "match": {}, "teams": {}, "me": {}},
            {"type": "ancillary", "payload": 1},
        ]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive_path = root / "fixture.zip"
            with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as output:
                output.writestr("shard-01.ndjson",
                    "\n".join(json.dumps(x, separators=(",", ":")) for x in records_a) + '\n{"type":"broken"\n\n')
                output.writestr("shard-02.ndjson",
                    "\n".join(json.dumps(x, separators=(",", ":")) for x in records_b) + "\n")
            with zipfile.ZipFile(archive_path) as archive:
                expanded = sum(item.file_size for item in archive.infolist())
            digest = convert.sha256_file(archive_path)
            first, second = root / "out-one", root / "out-two"
            manifest = convert.convert_archive(archive_path, first, expected_sha256=digest,
                expected_compressed_bytes=archive_path.stat().st_size,
                expected_uncompressed_bytes=expanded, expected_shards=2, batch_size=2)
            self.assertTrue(manifest["archive"]["crc_verified"])
            self.assertEqual(manifest["totals"]["valid_rows"], 6)
            self.assertEqual(manifest["totals"]["malformed_rows"], 1)
            self.assertEqual(manifest["totals"]["blank_lines"], 1)
            self.assertEqual(manifest["totals"]["family_counts"],
                {"matches": 1, "turns": 1, "logs": 1, "raw": 1, "misc": 2})
            self.assertEqual(manifest["families"]["matches"]["versions"], {"0.5.2.0": 1})
            self.assertEqual(manifest["families"]["misc"]["versions"], {"0.5.3.0": 1})
            self.assertFalse(manifest["malformed_rows_file"]["contains_raw_line_content"])
            self.assertTrue((first / "coverage_report.md").is_file())
            self.assertIn("Family coverage", (first / "coverage_report.md").read_text())
            for family in convert.FAMILIES:
                parquet = first / f"{family}.parquet"
                table = pq.read_table(parquet)
                self.assertEqual(table.num_rows, manifest["totals"]["family_counts"][family])
                metadata = pq.ParquetFile(parquet).metadata
                if metadata.num_row_groups:
                    self.assertEqual(metadata.row_group(0).column(0).compression, "ZSTD")
            match = pq.read_table(first / "matches.parquet").to_pylist()[0]
            self.assertEqual(match["source_shard"], "shard-01.ndjson")
            self.assertEqual(match["source_line_number"], 2)
            self.assertEqual(match["event_timestamp_utc"], "2026-11-02T00:01:00Z")
            self.assertEqual(match["original_json"], json.dumps(records_a[1], separators=(",", ":")))
            malformed = (first / "malformed_rows.jsonl").read_text()
            self.assertIn('"error_code":"invalid_json"', malformed)
            self.assertNotIn("broken", malformed)
            convert.convert_archive(archive_path, second, expected_sha256=digest,
                expected_compressed_bytes=archive_path.stat().st_size,
                expected_uncompressed_bytes=expanded, expected_shards=2, batch_size=2)
            for family in convert.FAMILIES:
                self.assertEqual(convert.sha256_file(first / f"{family}.parquet"),
                                 convert.sha256_file(second / f"{family}.parquet"))

if __name__ == "__main__":
    unittest.main()
