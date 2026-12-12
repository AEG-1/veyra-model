from __future__ import annotations

import hashlib
from contextlib import ExitStack
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

MODULE_DIR = Path(__file__).resolve().parents[1] / "scripts" / "historical_pvp_corpus"
sys.path.insert(0, str(MODULE_DIR))

import download_release  # noqa: E402
import verify_lineage  # noqa: E402

SOURCE_MODULE = MODULE_DIR / "verify_source_archive_release.py"
spec = importlib.util.spec_from_file_location("veyra_verify_source_archive_release", SOURCE_MODULE)
source_verify = importlib.util.module_from_spec(spec)
assert spec.loader is not None
sys.modules[spec.name] = source_verify
spec.loader.exec_module(source_verify)


class FakeResponse:
    def __init__(self, content: bytes):
        self.content = content

    def read(self) -> bytes:
        return self.content

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False


class VerifySourceArchiveReleaseTests(unittest.TestCase):
    def setUp(self):
        self.payload = b"synthetic source archive payload"
        self.sha256 = hashlib.sha256(self.payload).hexdigest()
        self.api_token = "synthetic-read-only-actions-token"
        self.asset_url = download_release.expected_asset_url(
            source_verify.SOURCE_ARCHIVE_TAG,
            source_verify.SOURCE_ARCHIVE_NAME,
        )
        self.release_api_url = (
            "https://api.github.com/repos/"
            f"{download_release.REPOSITORY}/releases/tags/{source_verify.SOURCE_ARCHIVE_TAG}"
        )
        self.source_run_url = (
            "https://api.github.com/repos/"
            f"{download_release.REPOSITORY}/actions/runs/{source_verify.PINNED_SOURCE_RUN_ID}"
        )
        self.release = {
            "id": source_verify.SOURCE_RELEASE_ID,
            "tag_name": source_verify.SOURCE_ARCHIVE_TAG,
            "draft": False,
            "prerelease": True,
            "published_at": "2026-12-07T02:08:24Z",
            "html_url": (
                f"https://github.com/{download_release.REPOSITORY}/releases/tag/"
                f"{source_verify.SOURCE_ARCHIVE_TAG}"
            ),
            "assets": [{
                "id": source_verify.SOURCE_ASSET_ID,
                "name": source_verify.SOURCE_ARCHIVE_NAME,
                "size": len(self.payload),
                "digest": "sha256:" + self.sha256,
                "browser_download_url": self.asset_url,
            }],
        }
        self.source_run = {
            "id": source_verify.PINNED_SOURCE_RUN_ID,
            "status": "completed",
            "conclusion": "success",
            "head_sha": source_verify.PINNED_SOURCE_HEAD_SHA,
            "path": download_release.SOURCE_WORKFLOW_PATH,
            "event": "push",
            "head_branch": download_release.ALLOWED_SOURCE_BRANCH,
        }

    def verification_pins(self):
        return (
            patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)),
            patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256),
        )

    def fake_request(self, calls, *, include_source_run=False):
        responses = {
            self.release_api_url: json.dumps(self.release).encode("utf-8"),
            self.source_run_url: json.dumps(self.source_run).encode("utf-8"),
        }

        def request(url, *, bearer_token=None):
            calls.append((url, bearer_token))
            self.assertEqual(bearer_token, self.api_token,
                             "only read-only API metadata requests should receive the token")
            if url not in responses or (url == self.source_run_url and not include_source_run):
                raise AssertionError("Unexpected metadata API URL: " + url)
            return FakeResponse(responses[url])
        return request

    def run_verifier(self, directory: Path, *, payload=None, returned_size=None, returned_sha=None):
        actual_payload = self.payload if payload is None else payload
        downloaded_paths = []
        metadata_calls = []

        def fake_download(url: str, destination: Path):
            self.assertEqual(url, self.asset_url)
            destination = Path(destination)
            downloaded_paths.append(destination)
            destination.write_bytes(actual_payload)
            size = len(actual_payload) if returned_size is None else returned_size
            digest = hashlib.sha256(actual_payload).hexdigest() if returned_sha is None else returned_sha
            return size, digest

        receipt_path = directory / "receipt.json"
        with ExitStack() as stack:
            stack.enter_context(patch.dict(os.environ, {"VEYRA_GITHUB_API_TOKEN": self.api_token}, clear=False))
            for pin_patch in self.verification_pins():
                stack.enter_context(pin_patch)
            stack.enter_context(patch.object(download_release, "request", side_effect=self.fake_request(metadata_calls)))
            stack.enter_context(patch.object(download_release, "download", side_effect=fake_download))
            receipt = source_verify.verify_source_archive_release(receipt_path=receipt_path)
        self.assertEqual(metadata_calls, [(self.release_api_url, self.api_token)])
        return receipt, receipt_path, downloaded_paths

    def test_downloads_exact_pinned_asset_anonymously_and_emits_metadata_only_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            receipt, receipt_path, downloaded_paths = self.run_verifier(Path(directory))
            self.assertTrue(receipt_path.is_file())
            self.assertEqual(json.loads(receipt_path.read_text(encoding="utf-8")), receipt)
            self.assertEqual(receipt["schema"], "veyra.wp_a.source_archive_anonymous_download_receipt.v1")
            self.assertEqual(receipt["release"]["id"], source_verify.SOURCE_RELEASE_ID)
            self.assertEqual(receipt["asset"]["id"], source_verify.SOURCE_ASSET_ID)
            self.assertEqual(receipt["asset"]["name"], "ezyZip.zip")
            self.assertEqual(receipt["asset"]["bytes"], len(self.payload))
            self.assertEqual(receipt["asset"]["server_sha256"], self.sha256)
            self.assertEqual(receipt["asset"]["download_sha256"], self.sha256)
            self.assertTrue(receipt["verification"]["public_download_succeeded"])
            self.assertEqual(receipt["verification"]["release_metadata_authentication"], "read_only_bearer_token")
            self.assertFalse(receipt["verification"]["raw_archive_retained"])
            self.assertFalse(receipt["verification"]["raw_archive_uploaded"])
            self.assertEqual(len(downloaded_paths), 1)
            self.assertFalse(downloaded_paths[0].exists(),
                             "the source archive must be removed with the temporary directory")

    def test_rejects_draft_or_non_prerelease_source_release(self):
        for field, value in (("draft", True), ("prerelease", False), ("published_at", None)):
            release = json.loads(json.dumps(self.release))
            release[field] = value
            with self.subTest(field=field), patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)), \
                    patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256):
                with self.assertRaises(ValueError):
                    source_verify.validate_source_release(release, source_verify.SOURCE_ARCHIVE_TAG)

    def test_rejects_wrong_release_or_asset_identity_and_inventory(self):
        cases = []
        wrong_release = json.loads(json.dumps(self.release))
        wrong_release["id"] += 1
        cases.append(wrong_release)
        wrong_tag = json.loads(json.dumps(self.release))
        wrong_tag["tag_name"] = "other"
        cases.append(wrong_tag)
        extra_asset = json.loads(json.dumps(self.release))
        extra_asset["assets"].append(dict(extra_asset["assets"][0], id=123, name="extra.zip"))
        cases.append(extra_asset)
        wrong_asset_id = json.loads(json.dumps(self.release))
        wrong_asset_id["assets"][0]["id"] += 1
        cases.append(wrong_asset_id)
        for release in cases:
            with self.subTest(release=release), patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)), \
                    patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256):
                with self.assertRaises(ValueError):
                    source_verify.validate_source_release(release, source_verify.SOURCE_ARCHIVE_TAG)

    def test_rejects_asset_size_or_server_digest_that_disagrees_with_pins(self):
        wrong_size = json.loads(json.dumps(self.release))
        wrong_size["assets"][0]["size"] += 1
        wrong_digest = json.loads(json.dumps(self.release))
        wrong_digest["assets"][0]["digest"] = "sha256:" + ("0" * 64)
        with patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)), \
                patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256):
            with self.assertRaisesRegex(ValueError, "byte size"):
                source_verify.validate_source_release(wrong_size, source_verify.SOURCE_ARCHIVE_TAG)
            with self.assertRaisesRegex(ValueError, "digest mismatch"):
                source_verify.validate_source_release(wrong_digest, source_verify.SOURCE_ARCHIVE_TAG)

    def test_rejects_downloaded_size_and_digest_mismatches(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {"VEYRA_GITHUB_API_TOKEN": self.api_token}, clear=False), \
                patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)), \
                patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256), \
                patch.object(download_release, "request", side_effect=self.fake_request([])), \
                patch.object(download_release, "download", return_value=(len(self.payload) - 1, self.sha256)):
            with self.assertRaisesRegex(ValueError, "size"):
                source_verify.verify_source_archive_release(receipt_path=Path(directory) / "receipt.json")

        wrong_payload = b"X" * len(self.payload)
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "digest mismatch"):
                self.run_verifier(Path(directory), payload=wrong_payload)

    def test_full_lineage_uses_the_pinned_source_run_and_deletes_temporary_zip(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            artifact_dir = root / "pinned-parquet"
            artifact_dir.mkdir()
            downloaded_archives = []
            metadata_calls = []
            required_checks = {
                "archive_sha256": True,
                "member_inventory_and_crc32": True,
                "parquet_sha256_and_size": True,
                "zstd_all_row_groups": True,
                "source_archive_sha_per_row": True,
                "unique_shard_line_coordinates": True,
                "byte_offsets_match_source": True,
                "row_sha256_matches_source_line": True,
                "every_source_line_mapped_once": True,
            }
            family_counts = {"logs": 1, "matches": 1, "turns": 1, "raw": 0, "misc": 1}
            parquet = {
                family: {
                    "rows": family_counts[family],
                    "bytes": 100,
                    "sha256": self.sha256,
                    "compression": "ZSTD",
                    "row_groups": 1,
                }
                for family in family_counts
            }
            lineage_result = {
                "schema": "veyra.historical_pvp_parquet_lineage_review.v1",
                "status": "verified_all_source_rows",
                "source_run_id": source_verify.PINNED_SOURCE_RUN_ID,
                "source_head_sha": source_verify.PINNED_SOURCE_HEAD_SHA,
                "archive": {
                    "sha256": self.sha256,
                    "compressed_bytes": len(self.payload),
                    "expanded_bytes_streamed": 999,
                    "members": 20,
                    "crc_verified_members": 20,
                    "ndjson_shards": 20,
                },
                "manifest_sha256": source_verify.PINNED_SOURCE_MANIFEST_SHA256,
                "valid_rows": 4,
                "matched_source_rows": 4,
                "unique_source_coordinates": 4,
                "blank_lines": 0,
                "malformed_rows": 0,
                "family_counts": family_counts,
                "parquet": parquet,
                "checks": required_checks,
                "raw_row_values_emitted": False,
            }

            def fake_download(url, destination):
                self.assertEqual(url, self.asset_url)
                destination = Path(destination)
                destination.write_bytes(self.payload)
                return len(self.payload), self.sha256

            def fake_lineage(artifact, archive, **kwargs):
                self.assertEqual(Path(artifact), artifact_dir)
                archive = Path(archive)
                self.assertTrue(archive.is_file(), "source bytes must exist during the lineage scan")
                downloaded_archives.append(archive)
                self.assertEqual(kwargs["expected_manifest_sha256"], source_verify.PINNED_SOURCE_MANIFEST_SHA256)
                self.assertEqual(kwargs["source_run_id"], source_verify.PINNED_SOURCE_RUN_ID)
                self.assertEqual(kwargs["source_head_sha"], source_verify.PINNED_SOURCE_HEAD_SHA)
                return lineage_result

            receipt_path = root / "receipt.json"
            with ExitStack() as stack:
                stack.enter_context(patch.dict(os.environ, {"VEYRA_GITHUB_API_TOKEN": self.api_token}, clear=False))
                for pin_patch in self.verification_pins():
                    stack.enter_context(pin_patch)
                stack.enter_context(patch.object(
                    download_release, "request",
                    side_effect=self.fake_request(metadata_calls, include_source_run=True)
                ))
                stack.enter_context(patch.object(download_release, "download", side_effect=fake_download))
                stack.enter_context(patch.object(verify_lineage, "verify_lineage", side_effect=fake_lineage))
                receipt = source_verify.verify_source_archive_release(
                    receipt_path=receipt_path,
                    parquet_artifact_dir=artifact_dir,
                )
            self.assertEqual(
                metadata_calls,
                [(self.release_api_url, self.api_token), (self.source_run_url, self.api_token)],
            )
            self.assertEqual(receipt["parquet_lineage"]["status"], "verified_all_source_rows")
            self.assertEqual(receipt["parquet_lineage"]["matched_source_rows"], 4)
            self.assertEqual(receipt["parquet_lineage"]["source_workflow"]["run_id"],
                             source_verify.PINNED_SOURCE_RUN_ID)
            self.assertFalse(receipt["parquet_lineage"]["raw_row_values_emitted"])
            self.assertTrue(receipt_path.is_file())
            self.assertEqual(len(downloaded_archives), 1)
            self.assertFalse(downloaded_archives[0].exists(),
                             "the source ZIP must be removed after full Parquet lineage verification")

    def test_rejects_other_tags_before_network_access(self):
        with (
            patch.object(download_release, "request") as request_mock,
            patch.object(download_release, "download") as download_mock,
        ):
            with self.assertRaisesRegex(ValueError, "Only the pinned"):
                source_verify.verify_source_archive_release(
                    tag="htmldump", receipt_path=Path("/tmp/unused-receipt.json")
                )
        request_mock.assert_not_called()
        download_mock.assert_not_called()


if __name__ == "__main__":
    unittest.main()
