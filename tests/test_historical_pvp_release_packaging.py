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
    def make_acceptance(self, root, source_run_id=123456, source_run_sha="c" * 40):
        manifest_path = root / "manifest.json"
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        report_path = root / manifest["coverage_report"]["path"]
        manifest_sha = digest(manifest_path)
        report_sha = digest(report_path)
        issue = {
            "number": 148,
            "state": "closed",
            "body": (
                "## WP-A acceptance\n"
                + package.acceptance_receipt_line(
                    source_run_id, source_run_sha, manifest_sha, report_sha
                )
                + "\n"
            ),
        }
        ack = package.acceptance_ack_token(
            source_run_id, source_run_sha, manifest_sha, report_sha
        )
        return issue, ack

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
                "timestamp_parse_status": {"timezone_naive_unverified": len(rows)},
                "timestamp_observations": {
                    "d.dt:string:nonempty_string:timezone_naive_unverified": len(rows)
                },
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

    def test_uploaded_asset_metadata_requires_exact_server_sha256(self):
        expected = [{
            "name": "matches-part-00000.parquet",
            "size": 1234,
            "digest": "sha256:" + "a" * 64,
        }]
        actual = [{
            "name": "matches-part-00000.parquet",
            "size": 1234,
            "digest": "sha256:" + "a" * 64,
        }]
        package.verify_uploaded_asset_metadata(expected, actual)

    def test_uploaded_asset_metadata_rejects_missing_null_and_malformed_digests(self):
        expected = [{
            "name": "manifest.json",
            "size": 200,
            "digest": "sha256:" + "b" * 64,
        }]
        invalid_actual = [
            {"name": "manifest.json", "size": 200},
            {"name": "manifest.json", "size": 200, "digest": None},
            {"name": "manifest.json", "size": 200, "digest": "sha256:not-a-digest"},
            {"name": "manifest.json", "size": 200, "digest": ""},
        ]
        for actual in invalid_actual:
            with self.subTest(actual=actual):
                with self.assertRaisesRegex(ValueError, "SHA-256 is missing or malformed"):
                    package.verify_uploaded_asset_metadata(expected, [actual])

    def test_uploaded_asset_metadata_rejects_digest_and_size_mismatches(self):
        expected = [{
            "name": "coverage_report.md",
            "size": 300,
            "digest": "sha256:" + "c" * 64,
        }]
        wrong_digest = [{
            "name": "coverage_report.md",
            "size": 300,
            "digest": "sha256:" + "d" * 64,
        }]
        with self.assertRaisesRegex(ValueError, "GitHub asset digest mismatch"):
            package.verify_uploaded_asset_metadata(expected, wrong_digest)

        wrong_size = [{
            "name": "coverage_report.md",
            "size": 301,
            "digest": "sha256:" + "c" * 64,
        }]
        with self.assertRaisesRegex(ValueError, "size mismatch"):
            package.verify_uploaded_asset_metadata(expected, wrong_size)

    def test_uploaded_asset_metadata_rejects_inventory_mismatch_and_duplicates(self):
        expected = [
            {"name": "a.json", "size": 10, "digest": "sha256:" + "a" * 64},
            {"name": "b.json", "size": 20, "digest": "sha256:" + "b" * 64},
        ]
        missing_asset = [{
            "name": "a.json", "size": 10, "digest": "sha256:" + "a" * 64,
        }]
        with self.assertRaisesRegex(ValueError, "names do not match"):
            package.verify_uploaded_asset_metadata(expected, missing_asset)

        duplicated_asset = [
            {"name": "a.json", "size": 10, "digest": "sha256:" + "a" * 64},
            {"name": "a.json", "size": 10, "digest": "sha256:" + "a" * 64},
        ]
        with self.assertRaisesRegex(ValueError, "duplicated"):
            package.verify_uploaded_asset_metadata(expected, duplicated_asset)

    def test_accepts_complete_unverified_timestamp_semantics_without_utc_inference(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "source"
            manifest = self.build_source(root)
            for family, stats in manifest["families"].items():
                self.assertEqual(
                    sum(stats["timestamp_observations"].values()),
                    manifest["totals"]["family_counts"][family],
                )
                self.assertEqual(
                    stats["timestamp_parse_status"],
                    {"timezone_naive_unverified": stats["rows"]},
                )
            validated, _ = package.validate_corpus(root)
            self.assertEqual(validated["totals"]["valid_rows"], 5)

    def test_rejects_incomplete_timestamp_observation_coverage(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "source"
            manifest = self.build_source(root)
            manifest["families"]["logs"]["timestamp_observations"] = {
                "d.dt:string:nonempty_string:timezone_naive_unverified": 0
            }
            (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "timestamp source/type/status observations"):
                package.validate_corpus(root)

    def test_rejects_boolean_timestamp_observation_counts(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "source"
            manifest = self.build_source(root)
            # bool is a subclass of int in Python; a one-row family must not
            # accept true as the numeric observation count 1.
            manifest["families"]["logs"]["timestamp_observations"] = {
                "d.dt:string:nonempty_string:timezone_naive_unverified": True
            }
            (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "timestamp source/type/status observations"):
                package.validate_corpus(root)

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
            acceptance_issue, acceptance_ack = self.make_acceptance(source)
            result = package.package_release(
                source, output, release_tag="historical-pvp-test",
                source_run_id=123456, source_run_sha="c" * 40,
                acceptance_issue=acceptance_issue, acceptance_ack=acceptance_ack,
                max_bytes=1024 * 1024,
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

    def test_release_requires_closed_issue_receipt_bound_to_exact_run_and_report(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "source"
            self.build_source(source)
            issue, ack = self.make_acceptance(source)

            open_issue = dict(issue, state="open")
            with self.assertRaisesRegex(ValueError, "must be the closed acceptance issue"):
                package.package_release(
                    source, root / "open-issue-output", release_tag="historical-pvp-test",
                    source_run_id=123456, source_run_sha="c" * 40,
                    acceptance_issue=open_issue, acceptance_ack=ack,
                    max_bytes=1024 * 1024,
                )

            wrong_issue_number = dict(issue, number=163)
            with self.assertRaisesRegex(ValueError, "must be the closed acceptance issue"):
                package.package_release(
                    source, root / "wrong-issue-output", release_tag="historical-pvp-test",
                    source_run_id=123456, source_run_sha="c" * 40,
                    acceptance_issue=wrong_issue_number, acceptance_ack=ack,
                    max_bytes=1024 * 1024,
                )

            wrong_run_id = dict(issue, body=issue["body"].replace("source_run_id=123456", "source_run_id=123457"))
            with self.assertRaisesRegex(ValueError, "exact acceptance receipt"):
                package.package_release(
                    source, root / "wrong-run-output", release_tag="historical-pvp-test",
                    source_run_id=123456, source_run_sha="c" * 40,
                    acceptance_issue=wrong_run_id, acceptance_ack=ack,
                    max_bytes=1024 * 1024,
                )

            wrong_head_sha = dict(issue, body=issue["body"].replace("source_head_sha=" + "c" * 40, "source_head_sha=" + "d" * 40))
            with self.assertRaisesRegex(ValueError, "exact acceptance receipt"):
                package.package_release(
                    source, root / "wrong-head-output", release_tag="historical-pvp-test",
                    source_run_id=123456, source_run_sha="c" * 40,
                    acceptance_issue=wrong_head_sha, acceptance_ack=ack,
                    max_bytes=1024 * 1024,
                )

            wrong_ack = "WP-A-ACCEPTED"
            with self.assertRaisesRegex(ValueError, "Typed acceptance acknowledgement"):
                package.package_release(
                    source, root / "wrong-ack-output", release_tag="historical-pvp-test",
                    source_run_id=123456, source_run_sha="c" * 40,
                    acceptance_issue=issue, acceptance_ack=wrong_ack,
                    max_bytes=1024 * 1024,
                )

            stale_issue = dict(issue, body=issue["body"].replace(
                "coverage_report_sha256=", "coverage_report_sha256=f"
            ))
            with self.assertRaisesRegex(ValueError, "exact acceptance receipt"):
                package.package_release(
                    source, root / "stale-report-output", release_tag="historical-pvp-test",
                    source_run_id=123456, source_run_sha="c" * 40,
                    acceptance_issue=stale_issue, acceptance_ack=ack,
                    max_bytes=1024 * 1024,
                )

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
