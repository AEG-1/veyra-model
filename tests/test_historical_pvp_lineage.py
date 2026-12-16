from __future__ import annotations

import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock
import zipfile

import pyarrow as pa
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))
import verify_lineage as lineage


LINEAGE_SCHEMA = pa.schema([
    ("source_archive_sha256", pa.string()),
    ("source_shard", pa.string()),
    ("source_line_number", pa.int64()),
    ("source_byte_offset", pa.int64()),
    ("family", pa.string()),
    ("row_sha256", pa.string()),
])


def digest(path: Path) -> str:
    return lineage.sha256_file(path)


class VerifyLineageTests(unittest.TestCase):
    def make_fixture(self, root: Path) -> tuple[Path, Path]:
        artifact = root / "artifact"
        artifact.mkdir()
        archive_path = root / "fixture.zip"
        shard_name = "shard-01.ndjson"
        records = [
            b'{"type":"log","d":{"id":"opaque-1"}}',
            b'{"type":"match_summary","d":{"ver":"0.5.2.0"}}',
        ]
        raw_lines = [record + b"\n" for record in records]
        with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr(shard_name, b"".join(raw_lines))
        archive_sha = digest(archive_path)
        with zipfile.ZipFile(archive_path) as archive:
            info = archive.getinfo(shard_name)
        rows_by_family = {family: [] for family in lineage.FAMILIES}
        offset = 0
        for line_number, (raw, family) in enumerate(zip(raw_lines, ("logs", "matches")), start=1):
            source_line = raw.rstrip(b"\r\n")
            rows_by_family[family].append({
                "source_archive_sha256": archive_sha,
                "source_shard": shard_name,
                "source_line_number": line_number,
                "source_byte_offset": offset,
                "family": family,
                "row_sha256": hashlib.sha256(source_line).hexdigest(),
            })
            offset += len(raw)

        parquet_meta = {}
        for family in lineage.FAMILIES:
            path = artifact / f"{family}.parquet"
            table = pa.Table.from_pylist(rows_by_family[family], schema=LINEAGE_SCHEMA)
            pq.write_table(table, path, compression="zstd")
            parquet_meta[family] = {
                "path": path.name,
                "rows": len(rows_by_family[family]),
                "bytes": path.stat().st_size,
                "sha256": digest(path),
                "compression": "ZSTD",
            }

        member = {
            "name": shard_name,
            "compressed_bytes": info.compress_size,
            "uncompressed_bytes": info.file_size,
            "crc32": f"{info.CRC:08x}",
            "ndjson": True,
            "line_count": 2,
            "valid_rows": 2,
            "blank_lines": 0,
            "malformed_rows": 0,
            "family_counts": {"logs": 1, "matches": 1, "turns": 0, "raw": 0, "misc": 0},
            "bytes_read": info.file_size,
            "crc_verified": True,
        }
        manifest = {
            "archive": {
                "sha256": archive_sha,
                "compressed_bytes": archive_path.stat().st_size,
                "actual_uncompressed_bytes_read": info.file_size,
                "declared_uncompressed_bytes": info.file_size,
                "crc_verified": True,
                "crc_verified_member_count": 1,
                "member_count": 1,
                "ndjson_shard_count": 1,
            },
            "members": [member],
            "totals": {
                "valid_rows": 2,
                "blank_lines": 0,
                "malformed_rows": 0,
                "family_counts": {"logs": 1, "matches": 1, "turns": 0, "raw": 0, "misc": 0},
            },
            "parser": {"row_hash_definition": lineage.ROW_HASH_DEFINITION},
            "parquet": parquet_meta,
        }
        (artifact / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        return artifact, archive_path

    def verify_fixture(self, artifact: Path, archive: Path) -> dict:
        with mock.patch.object(lineage, "PINNED_ARCHIVE_SHA256", digest(archive)), \
             mock.patch.object(lineage, "PINNED_ARCHIVE_BYTES", archive.stat().st_size), \
             mock.patch.object(lineage, "PINNED_ARCHIVE_MEMBER_COUNT", 1), \
             mock.patch.object(lineage, "PINNED_NDJSON_SHARD_COUNT", 1):
            return lineage.verify_lineage(
                artifact, archive,
                expected_manifest_sha256=None,
            )

    def test_verifies_every_source_coordinate_offset_and_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            artifact, archive = self.make_fixture(Path(directory))
            result = self.verify_fixture(artifact, archive)
            self.assertEqual(result["status"], "verified_all_source_rows")
            self.assertEqual(result["matched_source_rows"], 2)
            self.assertEqual(result["family_counts"]["logs"], 1)
            self.assertEqual(result["family_counts"]["matches"], 1)
            self.assertTrue(result["checks"]["row_sha256_matches_source_line"])
            self.assertFalse(result["raw_row_values_emitted"])

    def test_rejects_tampered_source_byte_offset(self):
        with tempfile.TemporaryDirectory() as directory:
            artifact, archive = self.make_fixture(Path(directory))
            path = artifact / "logs.parquet"
            rows = pq.read_table(path).to_pylist()
            rows[0]["source_byte_offset"] = 1
            pq.write_table(pa.Table.from_pylist(rows, schema=LINEAGE_SCHEMA), path, compression="zstd")
            manifest_path = artifact / "manifest.json"
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest["parquet"]["logs"]["bytes"] = path.stat().st_size
            manifest["parquet"]["logs"]["sha256"] = digest(path)
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            with self.assertRaisesRegex(lineage.LineageError, "byte offset differs"):
                self.verify_fixture(artifact, archive)

    def test_rejects_duplicate_source_coordinate_across_families(self):
        with tempfile.TemporaryDirectory() as directory:
            artifact, archive = self.make_fixture(Path(directory))
            path = artifact / "matches.parquet"
            rows = pq.read_table(path).to_pylist()
            rows[0]["source_line_number"] = 1
            rows[0]["source_byte_offset"] = 0
            pq.write_table(pa.Table.from_pylist(rows, schema=LINEAGE_SCHEMA), path, compression="zstd")
            manifest_path = artifact / "manifest.json"
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest["parquet"]["matches"]["bytes"] = path.stat().st_size
            manifest["parquet"]["matches"]["sha256"] = digest(path)
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            with self.assertRaisesRegex(lineage.LineageError, "Duplicate source shard/line coordinate"):
                self.verify_fixture(artifact, archive)


if __name__ == "__main__":
    unittest.main()
