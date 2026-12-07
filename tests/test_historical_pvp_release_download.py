from __future__ import annotations

import copy
import hashlib
import importlib.util
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
MODULE = ROOT / "scripts" / "historical_pvp_corpus" / "download_release.py"
spec = importlib.util.spec_from_file_location("veyra_download_release", MODULE)
download_release = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(download_release)


def sha256_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        self.close()


class DownloadReleaseTests(unittest.TestCase):
    def setUp(self):
        self.tag = "test-release-v1"
        self.readme = b"# VEYRA historical PvP dataset\n"
        self.payloads = {
            "manifest.json": b'{"schema":"test-parser-manifest"}\n',
            "coverage_report.md": b"# Coverage report\n",
            "malformed_rows.jsonl": b"",
            "matches-part-00000.parquet": b"PAR1-test-parquet-payload-PAREND",
        }
        self.distribution_assets = []
        for name, payload in self.payloads.items():
            if name.endswith(".parquet"):
                relative = f"parquet/matches/{name}"
            else:
                relative = f"metadata/{name}"
            self.distribution_assets.append({
                "name": name,
                "path": relative,
                "kind": "parquet_part" if name.endswith(".parquet") else "metadata",
                "bytes": len(payload),
                "sha256": sha256_bytes(payload),
            })

        self.distribution = {
            "schema": "veyra.historical_pvp_distribution_manifest.v1",
            "release_tag": self.tag,
            "repository": download_release.REPOSITORY,
            "source_workflow_run_id": 123456,
            "source_workflow_head_sha": "c" * 40,
            "source_archive_sha256": "a" * 64,
            "totals": {"valid_rows": 4},
            "assets": self.distribution_assets,
        }
        self.distribution_bytes = (
            json.dumps(self.distribution, sort_keys=True, indent=2) + "\n"
        ).encode("utf-8")
        self.checksum_targets = {
            "distribution_manifest.json": self.distribution_bytes,
            "README.md": self.readme,
            **{
                item["path"]: self.payloads[item["name"]]
                for item in self.distribution_assets
            },
        }
        self.sums_bytes = "".join(
            f"{sha256_bytes(payload)}  {relative}\n"
            for relative, payload in sorted(self.checksum_targets.items())
        ).encode("utf-8")
        self.asset_bytes = {
            "distribution_manifest.json": self.distribution_bytes,
            "README.md": self.readme,
            "SHA256SUMS": self.sums_bytes,
            **self.payloads,
        }
        self.api_url = (
            "https://api.github.com/repos/"
            f"{download_release.REPOSITORY}/releases/tags/{self.tag}"
        )
        self.download_urls = {
            name: (
                "https://github.com/"
                f"{download_release.REPOSITORY}/releases/download/{self.tag}/{name}"
            )
            for name in self.asset_bytes
        }
        self.release = {
            "tag_name": self.tag,
            "draft": False,
            "published_at": "2026-12-07T00:00:00Z",
            "html_url": (
                f"https://github.com/{download_release.REPOSITORY}/releases/tag/{self.tag}"
            ),
            "assets": [
                {
                    "name": name,
                    "size": len(payload),
                    "browser_download_url": self.download_urls[name],
                }
                for name, payload in self.asset_bytes.items()
            ],
        }
        self.responses = {
            self.api_url: json.dumps(self.release).encode("utf-8"),
            **{
                self.download_urls[name]: payload
                for name, payload in self.asset_bytes.items()
            },
        }

    def install_responses(self, responses=None):
        response_map = self.responses if responses is None else responses

        def fake_request(url):
            if url not in response_map:
                raise AssertionError(f"Unexpected public GET URL: {url}")
            return FakeResponse(response_map[url])

        return patch.object(download_release, "request", side_effect=fake_request)

    def test_fetches_every_public_asset_without_credentials_and_writes_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "dataset"
            with self.install_responses():
                receipt = download_release.fetch_release(self.tag, output)

            expected_count = len(self.release["assets"])
            self.assertEqual(receipt["verification"], "anonymous_https_download")
            self.assertEqual(receipt["verified_asset_count"], expected_count)
            self.assertEqual(
                receipt["verified_asset_bytes"],
                sum(item["size"] for item in self.release["assets"]),
            )
            self.assertEqual(receipt["source_workflow_run_id"], 123456)
            self.assertEqual(receipt["valid_rows"], 4)
            self.assertTrue((output / "parquet/matches/matches-part-00000.parquet").is_file())
            self.assertTrue((output / "metadata/manifest.json").is_file())
            self.assertTrue((output / "metadata/coverage_report.md").is_file())
            self.assertTrue((output / "metadata/malformed_rows.jsonl").is_file())
            self.assertEqual(
                (output / "metadata/SHA256SUMS").read_bytes(),
                (output / "SHA256SUMS").read_bytes(),
            )
            self.assertEqual(
                {item["path"] for item in receipt["assets"]},
                {"distribution_manifest.json", "SHA256SUMS", "README.md"}
                | {item["path"] for item in self.distribution_assets},
            )

    def test_public_get_request_never_adds_an_authorization_header(self):
        with patch.object(
            download_release.urllib.request,
            "urlopen",
            return_value=FakeResponse(b"ok"),
        ) as urlopen:
            with download_release.request("https://example.test/public-release") as response:
                self.assertEqual(response.read(), b"ok")

        request = urlopen.call_args.args[0]
        self.assertIsNone(request.get_header("Authorization"))
        self.assertEqual(request.get_header("User-agent"), download_release.USER_AGENT)

    def test_rejects_draft_or_unpublished_release(self):
        for field, value in (("draft", True), ("published_at", None)):
            with self.subTest(field=field):
                release = copy.deepcopy(self.release)
                release[field] = value
                responses = dict(self.responses)
                responses[self.api_url] = json.dumps(release).encode("utf-8")
                with tempfile.TemporaryDirectory() as directory:
                    output = Path(directory) / "dataset"
                    with self.install_responses(responses):
                        with self.assertRaisesRegex(ValueError, "not publicly published"):
                            download_release.fetch_release(self.tag, output)
                    self.assertFalse(output.exists())

    def test_rejects_release_inventory_that_differs_from_distribution_manifest(self):
        release = copy.deepcopy(self.release)
        release["assets"].append({
            "name": "unexpected.txt",
            "size": 1,
            "browser_download_url": (
                f"https://github.com/{download_release.REPOSITORY}/releases/download/"
                f"{self.tag}/unexpected.txt"
            ),
        })
        responses = dict(self.responses)
        responses[self.api_url] = json.dumps(release).encode("utf-8")
        with tempfile.TemporaryDirectory() as directory:
            with self.install_responses(responses):
                with self.assertRaisesRegex(ValueError, "Release asset inventory mismatch"):
                    download_release.fetch_release(self.tag, Path(directory) / "dataset")

    def test_rejects_checksum_inventory_that_does_not_cover_every_asset(self):
        lines = self.sums_bytes.decode("utf-8").splitlines()
        lines = [line for line in lines if not line.endswith("  README.md")]
        sums_bytes = ("\n".join(lines) + "\n").encode()
        release = copy.deepcopy(self.release)
        for asset in release["assets"]:
            if asset["name"] == "SHA256SUMS":
                asset["size"] = len(sums_bytes)
        responses = dict(self.responses)
        responses[self.api_url] = json.dumps(release).encode("utf-8")
        responses[self.download_urls["SHA256SUMS"]] = sums_bytes
        with tempfile.TemporaryDirectory() as directory:
            with self.install_responses(responses):
                with self.assertRaisesRegex(ValueError, "SHA256SUMS inventory mismatch"):
                    download_release.fetch_release(self.tag, Path(directory) / "dataset")

    def test_rejects_path_traversal_in_distribution_manifest(self):
        distribution = copy.deepcopy(self.distribution)
        distribution["assets"][0]["path"] = "../escape.json"
        distribution_bytes = (
            json.dumps(distribution, sort_keys=True, indent=2) + "\n"
        ).encode("utf-8")
        checksums = dict(self.checksum_targets)
        checksums["distribution_manifest.json"] = distribution_bytes
        sums_bytes = "".join(
            f"{sha256_bytes(payload)}  {relative}\n"
            for relative, payload in sorted(checksums.items())
        ).encode("utf-8")
        release = copy.deepcopy(self.release)
        for asset in release["assets"]:
            if asset["name"] == "distribution_manifest.json":
                asset["size"] = len(distribution_bytes)
        responses = dict(self.responses)
        responses[self.api_url] = json.dumps(release).encode("utf-8")
        responses[self.download_urls["distribution_manifest.json"]] = distribution_bytes
        responses[self.download_urls["SHA256SUMS"]] = sums_bytes

        with tempfile.TemporaryDirectory() as directory:
            with self.install_responses(responses):
                with self.assertRaisesRegex(ValueError, "Unsafe release path"):
                    download_release.fetch_release(self.tag, Path(directory) / "dataset")

    def test_rejects_corrupted_asset_and_removes_partial_download(self):
        responses = dict(self.responses)
        original = self.payloads["matches-part-00000.parquet"]
        corrupted = bytes([original[0] ^ 1]) + original[1:]
        responses[self.download_urls["matches-part-00000.parquet"]] = corrupted

        with tempfile.TemporaryDirectory() as directory:
            parent = Path(directory)
            output = parent / "dataset"
            with self.install_responses(responses):
                with self.assertRaisesRegex(ValueError, "failed size/SHA-256 verification"):
                    download_release.fetch_release(self.tag, output)
            self.assertFalse(output.exists())
            self.assertEqual(list(parent.iterdir()), [])

    def test_rejects_existing_output_directory_before_network_access(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "dataset"
            output.mkdir()
            with self.install_responses() as request_mock:
                with self.assertRaises(FileExistsError):
                    download_release.fetch_release(self.tag, output)
                request_mock.assert_not_called()

    def test_rejects_unsafe_checksum_paths_and_duplicate_entries(self):
        valid_digest = "a" * 64
        invalid_contents = [
            f"{valid_digest}  ../outside\n",
            f"{valid_digest}  metadata/../outside\n",
            f"{valid_digest}  duplicate.txt\n{valid_digest}  duplicate.txt\n",
        ]
        for content in invalid_contents:
            with self.subTest(content=content):
                with self.assertRaises(ValueError):
                    download_release.parse_sha256sums(content)


if __name__ == "__main__":
    unittest.main()
