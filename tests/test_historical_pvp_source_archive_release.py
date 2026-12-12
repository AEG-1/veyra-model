from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
MODULE_DIR = ROOT / "scripts" / "historical_pvp_corpus"
sys.path.insert(0, str(MODULE_DIR))

import download_release  # noqa: E402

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
        self.asset_url = download_release.expected_asset_url(
            source_verify.SOURCE_ARCHIVE_TAG,
            source_verify.SOURCE_ARCHIVE_NAME,
        )
        self.release_api_url = (
            "https://api.github.com/repos/"
            f"{download_release.REPOSITORY}/releases/tags/{source_verify.SOURCE_ARCHIVE_TAG}"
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

    def run_verifier(self, directory: Path, *, release=None, payload=None,
                     returned_size=None, returned_sha=None):
        actual_payload = self.payload if payload is None else payload
        metadata = self.release if release is None else release
        response = FakeResponse(json.dumps(metadata).encode("utf-8"))
        downloaded_paths = []

        def fake_download(url: str, destination: Path):
            self.assertEqual(url, self.asset_url)
            destination = Path(destination)
            downloaded_paths.append(destination)
            destination.write_bytes(actual_payload)
            size = len(actual_payload) if returned_size is None else returned_size
            digest = hashlib.sha256(actual_payload).hexdigest() if returned_sha is None else returned_sha
            return size, digest

        receipt_path = directory / "receipt.json"
        with (
            patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)),
            patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256),
            patch.object(download_release, "request", return_value=response) as request_mock,
            patch.object(download_release, "download", side_effect=fake_download),
        ):
            receipt = source_verify.verify_source_archive_release(receipt_path=receipt_path)
        request_mock.assert_called_once_with(self.release_api_url)
        return receipt, receipt_path, downloaded_paths

    def test_verifies_exact_public_asset_and_emits_metadata_only_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            receipt, receipt_path, downloaded_paths = self.run_verifier(Path(directory))
            self.assertTrue(receipt_path.is_file())
            self.assertEqual(json.loads(receipt_path.read_text(encoding="utf-8")), receipt)
            self.assertEqual(receipt["schema"], "veyra.wp_a.source_archive_anonymous_download_receipt.v1")
            self.assertEqual(receipt["asset"]["name"], "ezyZip.zip")
            self.assertEqual(receipt["asset"]["bytes"], len(self.payload))
            self.assertEqual(receipt["asset"]["server_sha256"], self.sha256)
            self.assertEqual(receipt["asset"]["download_sha256"], self.sha256)
            self.assertTrue(receipt["verification"]["public_download_succeeded"])
            self.assertFalse(receipt["verification"]["raw_archive_retained"])
            self.assertFalse(receipt["verification"]["raw_archive_uploaded"])
            self.assertEqual(len(downloaded_paths), 1)
            self.assertFalse(downloaded_paths[0].exists(),
                             "the source archive must be removed with the temporary directory")

    def test_rejects_draft_or_non_prerelease_source_release(self):
        for field, value in (("draft", True), ("prerelease", False), ("published_at", None)):
            release = json.loads(json.dumps(self.release))
            release[field] = value
            with self.subTest(field=field), tempfile.TemporaryDirectory() as directory:
                response = FakeResponse(json.dumps(release).encode("utf-8"))
                with (
                    patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)),
                    patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256),
                    patch.object(download_release, "request", return_value=response),
                    patch.object(download_release, "download") as download_mock,
                ):
                    with self.assertRaises(ValueError):
                        source_verify.verify_source_archive_release(receipt_path=Path(directory) / "receipt.json")
                download_mock.assert_not_called()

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
            with self.subTest(release=release), tempfile.TemporaryDirectory() as directory:
                response = FakeResponse(json.dumps(release).encode("utf-8"))
                with (
                    patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)),
                    patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256),
                    patch.object(download_release, "request", return_value=response),
                    patch.object(download_release, "download") as download_mock,
                ):
                    with self.assertRaises(ValueError):
                        source_verify.verify_source_archive_release(receipt_path=Path(directory) / "receipt.json")
                download_mock.assert_not_called()

    def test_rejects_size_mismatch_before_download(self):
        release = json.loads(json.dumps(self.release))
        release["assets"][0]["size"] += 1
        with tempfile.TemporaryDirectory() as directory:
            response = FakeResponse(json.dumps(release).encode("utf-8"))
            with (
                patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)),
                patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256),
                patch.object(download_release, "request", return_value=response),
                patch.object(download_release, "download") as download_mock,
            ):
                with self.assertRaisesRegex(ValueError, "byte size"):
                    source_verify.verify_source_archive_release(receipt_path=Path(directory) / "receipt.json")
            download_mock.assert_not_called()

    def test_rejects_server_digest_that_disagrees_with_source_pin(self):
        release = json.loads(json.dumps(self.release))
        release["assets"][0]["digest"] = "sha256:" + ("0" * 64)
        with tempfile.TemporaryDirectory() as directory:
            response = FakeResponse(json.dumps(release).encode("utf-8"))
            with (
                patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)),
                patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256),
                patch.object(download_release, "request", return_value=response),
                patch.object(download_release, "download") as download_mock,
            ):
                with self.assertRaisesRegex(ValueError, "digest mismatch"):
                    source_verify.verify_source_archive_release(receipt_path=Path(directory) / "receipt.json")
            download_mock.assert_not_called()

    def test_rejects_downloaded_size_and_digest_mismatches(self):
        with tempfile.TemporaryDirectory() as directory:
            response = FakeResponse(json.dumps(self.release).encode("utf-8"))
            with (
                patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)),
                patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256),
                patch.object(download_release, "request", return_value=response),
                patch.object(download_release, "download", return_value=(len(self.payload) - 1, self.sha256)),
            ):
                with self.assertRaisesRegex(ValueError, "size"):
                    source_verify.verify_source_archive_release(receipt_path=Path(directory) / "receipt.json")

        wrong_payload = b"X" * len(self.payload)
        with tempfile.TemporaryDirectory() as directory:
            response = FakeResponse(json.dumps(self.release).encode("utf-8"))

            def corrupted_download(url, destination):
                Path(destination).write_bytes(wrong_payload)
                return len(wrong_payload), hashlib.sha256(wrong_payload).hexdigest()

            with (
                patch.object(source_verify, "SOURCE_ARCHIVE_BYTES", len(self.payload)),
                patch.object(download_release, "PINNED_SOURCE_ARCHIVE_SHA256", self.sha256),
                patch.object(download_release, "request", return_value=response),
                patch.object(download_release, "download", side_effect=corrupted_download),
            ):
                with self.assertRaisesRegex(ValueError, "digest mismatch"):
                    source_verify.verify_source_archive_release(receipt_path=Path(directory) / "receipt.json")

    def test_rejects_other_tags_before_network_access(self):
        with patch.object(download_release, "request") as request_mock:
            with self.assertRaisesRegex(ValueError, "Only the pinned"):
                source_verify.verify_source_archive_release(
                    tag="htmldump", receipt_path=Path("/tmp/unused-receipt.json")
                )
        request_mock.assert_not_called()


if __name__ == "__main__":
    unittest.main()
