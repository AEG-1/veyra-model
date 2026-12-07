import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[1]
MODULE = ROOT / "scripts" / "historical_pvp_corpus" / "package_release.py"
spec = importlib.util.spec_from_file_location("veyra_package_release", MODULE)
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


def digest(path):
    return package.sha256_file(path)


def make_parquet(path, rows, row_group_size=1):
    schema = pa.schema([("row_sha256", pa.string()), ("payload", pa.string())])
    table = pa.Table.from_pylist(rows, schema=schema)
    writer = pq.ParquetWriter(path, schema, compression="zstd",
        compression_level=9, use_dictionary=False, write_statistics=True)
    try:
        writer.write_table(table, row_group_size=row_group_size)
    finally:
        writer.close()


class PackageReleaseTests(unittest.TestCase):
    def build_source(self, root, family_counts=None):
        root.mkdir(parents=True, exist_ok=True)
        counts = family_counts or {name: 1 for name in package.FAMILIES}
        parquet_manifest = {}
        family_manifest = {}
        for family in package.FAMILIES:
            rows = []
            for index in range(counts[family]):
                raw = f"{family}:{index}".encode()
                rows.append({"row_sha256": hashlib.sha256(raw).hexdigest(), "payload": raw.decode()})
            path = root / f"{family}.parquet"
            make_parquet(path, rows)
            parquet_manifest[family] = {
                "path": path.name, "rows": len(rows), "bytes": path.stat().st_size,
                "sha256": digest(path), "compression": "ZSTD",
            }
            family_manifest[family] = {
                "rows": len(rows), "versions": {"0.5.2.0": len(rows)},
                "timestamp_parse_status": {"parsed_utc": len(rows)},
            }

        report = root / "coverage_report.md"
        report.write_text(
            "## Perspective-stratified field coverage\n"
            "spectator player unknown\n"
            "## Version and match mode coverage\n"
            "match mode version field paths\n"
            "## Timestamp and cursor coverage\n"
            "timestamp cursor source path availability\n",
            encoding="utf-8",
        )
        malformed = root / "malformed_rows.jsonl"
        malformed.write_text("", encoding="utf-8")
        manifest = {
            "schema": "veyra.historical_pvp_corpus_manifest.v1",
            "parser": {"version": "test", "pyarrow_version": pa.__version__},
            "archive": {
                "sha256": package.PINNED_SHA256, "crc_verified": True,
                "crc_verified_member_count": 20, "member_count": 20,
                "ndjson_shard_count": 20, "compressed_bytes": 502170934,
            },
            "members": [
                {"name": f"part-{index:02d}.ndjson", "ndjson": True, "crc_verified": True}
                for index in range(20)
            ],
            "totals": {
                "valid_rows": sum(counts.values()), "blank_lines": 0, "malformed_rows": 0,
                "family_counts": counts,
            },
            "families": family_manifest,
            "parquet": parquet_manifest,
            "coverage_report": {"path": report.name, "sha256": digest(report)},
            "malformed_rows_file": {
                "path": malformed.name, "rows": 0, "contains_raw_line_content": False,
                "sha256": digest(malformed),
            },
        }
        (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        return manifest

    def test_rejects_all_misc_diagnostic_output(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "source"
            counts = {name: 0 for name in package.FAMILIES}
            counts["misc"] = 10
            self.build_source(root, counts)
            with self.assertRaisesRegex(ValueError, "all-misc classification"):
                package.validate_corpus(root)

    def test_release_packaging_preserves_rows_and_emits_checksums(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "source"
            self.build_source(source)
            output = root / "package"
            result = package.package_release(
                source, output, release_tag="historical-pvp-test",
                source_run_id=123456, source_run_sha="c" * 40, max_bytes=1024 * 1024,
            )
            self.assertEqual(result["totals"]["valid_rows"], 5)
            self.assertEqual(result["source_archive_sha256"], package.PINNED_SHA256)
            self.assertEqual(result["source_workflow_head_sha"], "c" * 40)
            self.assertTrue((output / "distribution_manifest.json").is_file())
            self.assertTrue((output / "SHA256SUMS").is_file())
            self.assertTrue((output / "README.md").is_file())
            for family in package.FAMILIES:
                self.assertEqual(sum(p["rows"] for p in result["families"][family]["parts"]), 1)
                for part in result["families"][family]["parts"]:
                    path = output / part["path"]
                    self.assertLess(path.stat().st_size, 1024 * 1024)
                    self.assertEqual(digest(path), part["sha256"])
                    self.assertEqual(pq.ParquetFile(path).metadata.num_rows, 1)

    def test_large_family_is_split_into_valid_row_group_aligned_parquet_parts(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "large.parquet"
            rng = __import__("random").Random(17)
            alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
            rows = []
            for index in range(100):
                payload = "".join(rng.choice(alphabet) for _ in range(3000))
                rows.append({
                    "row_sha256": hashlib.sha256(f"row-{index}".encode()).hexdigest(),
                    "payload": payload,
                })
            make_parquet(source, rows, row_group_size=5)
            destination = root / "parts"
            parts = package.partition_parquet(
                source, destination, "misc", max_bytes=40 * 1024
            )
            self.assertGreater(len(parts), 1)
            self.assertEqual(sum(part["rows"] for part in parts), 100)
            self.assertTrue(all(part["bytes"] <= 40 * 1024 for part in parts))
            observed = []
            for part in parts:
                path = destination / part["name"]
                table = pq.read_table(path)
                observed.extend(table.column("row_sha256").to_pylist())
            self.assertEqual(observed, [row["row_sha256"] for row in rows])


if __name__ == "__main__":
    unittest.main()
