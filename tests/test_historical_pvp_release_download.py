from __future__ import annotations

import copy
import hashlib
import importlib.util
import io
import json
import os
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
    def __init__(self, content: bytes, url: str):
        super().__init__(content)
        self.url = url

    def geturl(self):
        return self.url

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        self.close()


class DownloadReleaseTests(unittest.TestCase):
    def setUp(self):
        self.tag = "test-release-v1"
        self.source_run_id = 123456
        self.source_head_sha = "c" * 40
        self.readme = (
            "# VEYRA historical PvP dataset\n\n"
            f"- Release: {self.tag}\n"
            f"- Source archive SHA-256: {download_release.PINNED_SOURCE_ARCHIVE_SHA256}\n"
            f"- Full-corpus workflow run: {self.source_run_id}\n"
            f"- Parser/workflow commit: {self.source_head_sha}\n"
            "- Total valid rows: 4\n"
        ).encode("utf-8")

        self.payloads = {
            "coverage_report.md": b"# Perspective-stratified field coverage\nspectator player unknown\n",
            "malformed_rows.jsonl": b"",
            "matches-part-00000.parquet": b"PAR1-test-parquet-payload-PAREND",
        }
        self.parser_manifest = {
            "schema": "veyra.historical_pvp_corpus_manifest.v1",
            "archive": {
                "sha256": download_release.PINNED_SOURCE_ARCHIVE_SHA256,
                "crc_verified": True,
                "crc_verified_member_count": 20,
                "member_count": 20,
                "ndjson_shard_count": 20,
            },
            "totals": {"valid_rows": 4},
            "coverage_report": {
                "path": "coverage_report.md",
                "sha256": sha256_bytes(self.payloads["coverage_report.md"]),
            },
        }
        self.payloads["manifest.json"] = (
            json.dumps(self.parser_manifest, sort_keys=True, indent=2) + "\n"
        ).encode("utf-8")

        self.distribution_assets = [
            {
                "name": "manifest.json",
                "path": "metadata/manifest.json",
                "kind": "parser_manifest",
                "bytes": len(self.payloads["manifest.json"]),
                "sha256": sha256_bytes(self.payloads["manifest.json"]),
            },
            {
                "name": "coverage_report.md",
                "path": "metadata/coverage_report.md",
                "kind": "coverage_report",
                "bytes": len(self.payloads["coverage_report.md"]),
                "sha256": sha256_bytes(self.payloads["coverage_report.md"]),
            },
            {
                "name": "malformed_rows.jsonl",
                "path": "metadata/malformed_rows.jsonl",
                "kind": "malformed_rows",
                "bytes": len(self.payloads["malformed_rows.jsonl"]),
                "sha256": sha256_bytes(self.payloads["malformed_rows.jsonl"]),
            },
            {
                "name": "matches-part-00000.parquet",
                "path": "parquet/matches/matches-part-00000.parquet",
                "kind": "parquet_part",
                "bytes": len(self.payloads["matches-part-00000.parquet"]),
                "sha256": sha256_bytes(self.payloads["matches-part-00000.parquet"]),
            },
        ]
        self.distribution = {
            "schema": "veyra.historical_pvp_distribution_manifest.v1",
            "release_tag": self.tag,
            "repository": download_release.REPOSITORY,
            "source_workflow_run_id": self.source_run_id,
            "source_workflow_head_sha": self.source_head_sha,
            "source_archive_sha256": download_release.PINNED_SOURCE_ARCHIVE_SHA256,
            "source_manifest_sha256": sha256_bytes(self.payloads["manifest.json"]),
            "source_coverage_report_sha256": sha256_bytes(self.payloads["coverage_report.md"]),
            "totals": self.parser_manifest["totals"],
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
        self.run_url = (
            "https://api.github.com/repos/"
            f"{download_release.REPOSITORY}/actions/runs/{self.source_run_id}"
        )
        self.download_urls = {
            name: download_release.expected_asset_url(self.tag, name)
            for name in self.asset_bytes
        }
        self.release = {
            "tag_name": self.tag,
            "draft": False,
            "published_at": "2026-12-07T00:00:00Z",
            "target_commitish": self.source_head_sha,
            "html_url": (
                f"https://github.com/{download_release.REPOSITORY}/releases/tag/{self.tag}"
            ),
            "assets": [
                {
                    "name": name,
                    "size": len(payload),
                    "digest": "sha256:" + sha256_bytes(payload),
                    "browser_download_url": self.download_urls[name],
                }
                for name, payload in self.asset_bytes.items()
            ],
        }
        self.source_run = {
            "id": self.source_run_id,
            "status": "completed",
            "conclusion": "success",
            "head_sha": self.source_head_sha,
            "path": download_release.SOURCE_WORKFLOW_PATH,
            "event": "workflow_dispatch",
            "head_branch": "work/plan07-historical-pvp-workpackage-a",
        }
        self.responses = {
            self.api_url: json.dumps(self.release).encode("utf-8"),
            self.run_url: json.dumps(self.source_run).encode("utf-8"),
            **{
                self.download_urls[name]: payload
                for name, payload in self.asset_bytes.items()
            },
        }
        self.request_calls = []

    def install_responses(self, responses=None):
        response_map = self.responses if responses is None else responses

        def fake_request(url, *, bearer_token=None):
            self.request_calls.append((url, bearer_token))
            if bearer_token is not None and not url.startswith("https://api.github.com/"):
                raise AssertionError("A bearer token must never be sent to a release asset URL")
            if url not in response_map:
                raise AssertionError(f"Unexpected public GET URL: {url}")
            return FakeResponse(response_map[url], url)

        return patch.object(download_release, "request", side_effect=fake_request)

    def test_fetches_every_public_asset_and_binds_receipt_to_source_run(self):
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
            self.assertEqual(receipt["source_workflow_run_id"], self.source_run_id)
            self.assertEqual(receipt["source_workflow_event"], "workflow_dispatch")
            self.assertEqual(
                receipt["source_workflow_branch"],
                "work/plan07-historical-pvp-workpackage-a",
            )
            self.assertEqual(receipt["source_workflow_head_sha"], self.source_head_sha)
            self.assertEqual(
                receipt["source_archive_sha256"],
                download_release.PINNED_SOURCE_ARCHIVE_SHA256,
            )
            self.assertEqual(receipt["source_manifest_sha256"], self.distribution["source_manifest_sha256"])
            self.assertEqual(receipt["source_coverage_report_sha256"], self.distribution["source_coverage_report_sha256"])
            self.assertEqual(receipt["valid_rows"], 4)
            self.assertTrue((output / "parquet/matches/matches-part-00000.parquet").is_file())
            self.assertTrue((output / "metadata/manifest.json").is_file())
            self.assertTrue((output / "metadata/coverage_report.md").is_file())
            self.assertTrue((output / "metadata/malformed_rows.jsonl").is_file())
            self.assertEqual(
                (output / "metadata/SHA256SUMS").read_bytes(),
                (output / "SHA256SUMS").read_bytes(),
            )

    def test_public_get_request_never_adds_an_authorization_header(self):
        url = "https://api.github.com/repos/example/repository"

        class FakeOpener:
            def __init__(self):
                self.request = None

            def open(self, request, timeout):
                self.request = request
                self.timeout = timeout
                return FakeResponse(b"ok", request.full_url)

        fake_opener = FakeOpener()
        with patch.object(
            download_release.urllib.request,
            "build_opener",
            return_value=fake_opener,
        ) as build_opener:
            with download_release.request(url) as response:
                self.assertEqual(response.read(), b"ok")

        self.assertEqual(
            build_opener.call_args.args[0].__class__,
            download_release.AllowlistedRedirectHandler,
        )
        self.assertEqual(fake_opener.timeout, 60)
        self.assertIsNotNone(fake_opener.request)
        self.assertIsNone(fake_opener.request.get_header("Authorization"))
        self.assertEqual(fake_opener.request.get_header("User-agent"), download_release.USER_AGENT)

    def test_fetch_release_authenticates_api_metadata_but_not_asset_downloads(self):
        token = "workflow-read-only-token"
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {"VEYRA_GITHUB_API_TOKEN": token}, clear=True):
            with self.install_responses():
                download_release.fetch_release(self.tag, Path(directory) / "dataset")

        metadata_calls = [
            (url, bearer) for url, bearer in self.request_calls
            if url in {self.api_url, self.run_url}
        ]
        self.assertEqual(metadata_calls, [
            (self.api_url, token),
            (self.run_url, token),
        ])
        asset_calls = [
            (url, bearer) for url, bearer in self.request_calls
            if url not in {self.api_url, self.run_url}
        ]
        self.assertEqual(len(asset_calls), len(self.asset_bytes))
        self.assertTrue(all(bearer is None for _, bearer in asset_calls),
                        "release byte requests must remain anonymous")

    def test_bearer_token_is_restricted_to_github_api_metadata(self):
        api_url = "https://api.github.com/repos/example/repository"

        class FakeOpener:
            def __init__(self):
                self.request = None

            def open(self, request, timeout):
                self.request = request
                self.timeout = timeout
                return FakeResponse(b"ok", request.full_url)

        fake_opener = FakeOpener()
        with patch.object(
            download_release.urllib.request,
            "build_opener",
            return_value=fake_opener,
        ):
            with download_release.request(api_url, bearer_token="read-only-token") as response:
                self.assertEqual(response.read(), b"ok")

        self.assertEqual(fake_opener.request.get_header("Authorization"), "Bearer read-only-token")
        self.assertEqual(fake_opener.timeout, 60)
        with self.assertRaisesRegex(ValueError, "only be sent to api.github.com"):
            download_release.request(
                "https://github.com/example/repository/releases/download/tag/asset.zip",
                bearer_token="read-only-token",
            )

    def test_cross_host_redirect_removes_api_bearer_authorization(self):
        handler = download_release.AllowlistedRedirectHandler()
        original = download_release.urllib.request.Request(
            "https://api.github.com/repos/example/repository"
        )
        original.add_header("Authorization", "Bearer read-only-token")
        response = FakeResponse(b"", "https://api.github.com/start")

        redirected = handler.redirect_request(
            original,
            response,
            302,
            "Found",
            {},
            "https://release-assets.githubusercontent.com/asset",
        )
        self.assertIsNone(redirected.get_header("Authorization"))

        same_host = handler.redirect_request(
            original,
            response,
            302,
            "Found",
            {},
            "https://api.github.com/repos/example/repository/metadata",
        )
        self.assertEqual(same_host.get_header("Authorization"), "Bearer read-only-token")

    def test_streamed_asset_download_never_forwards_metadata_bearer_token(self):
        url = "https://github.com/example/repository/releases/download/tag/asset.zip"
        payload = b"anonymous asset payload"
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / "asset.zip"
            with patch.object(
                download_release,
                "request",
                return_value=FakeResponse(payload, url),
            ) as request_mock:
                size, digest = download_release.download(url, destination)
            request_mock.assert_called_once_with(url)
            self.assertEqual(size, len(payload))
            self.assertEqual(digest, sha256_bytes(payload))
            self.assertEqual(destination.read_bytes(), payload)

    def test_request_rejects_untrusted_hosts_and_redirects_before_following(self):
        with self.assertRaisesRegex(ValueError, "allowed HTTPS host"):
            download_release.request("https://example.test/public-release")

        handler = download_release.AllowlistedRedirectHandler()
        original = download_release.urllib.request.Request(
            "https://api.github.com/repos/example/repository"
        )
        with self.assertRaisesRegex(ValueError, "redirected to an unexpected host"):
            handler.redirect_request(
                original,
                FakeResponse(b"", "https://api.github.com/start"),
                302,
                "Found",
                {},
                "https://example.test/redirected",
            )

        allowed = handler.redirect_request(
            original,
            FakeResponse(b"", "https://api.github.com/start"),
            302,
            "Found",
            {},
            "https://release-assets.githubusercontent.com/asset",
        )
        self.assertEqual(
            allowed.full_url,
            "https://release-assets.githubusercontent.com/asset",
        )

    def test_redirect_rejects_nonstandard_ports_and_url_credentials(self):
        handler = download_release.AllowlistedRedirectHandler()
        original = download_release.urllib.request.Request("https://api.github.com/start")
        for target in (
            "https://release-assets.githubusercontent.com:444/asset",
            "https://user:password@release-assets.githubusercontent.com/asset",
            "http://release-assets.githubusercontent.com/asset",
        ):
            with self.subTest(target=target):
                with self.assertRaisesRegex(ValueError, "redirected to an unexpected host"):
                    handler.redirect_request(
                        original, FakeResponse(b"", "https://api.github.com/start"), 302, "Found", {}, target
                    )

    def test_rejects_missing_null_malformed_and_mismatched_server_digest_for_sha256sums(self):
        cases = [
            ("missing", "__missing__", "missing or malformed"),
            ("null", None, "missing or malformed"),
            ("malformed", "sha256:not-a-digest", "missing or malformed"),
            ("mismatched", "sha256:" + "0" * 64, "digest mismatch: SHA256SUMS"),
        ]
        for label, server_digest, expected_error in cases:
            with self.subTest(case=label):
                release = copy.deepcopy(self.release)
                sums_asset = next(
                    asset for asset in release["assets"] if asset["name"] == "SHA256SUMS"
                )
                if server_digest == "__missing__":
                    sums_asset.pop("digest")
                else:
                    sums_asset["digest"] = server_digest
                responses = dict(self.responses)
                responses[self.api_url] = json.dumps(release).encode("utf-8")

                with tempfile.TemporaryDirectory() as directory:
                    with self.install_responses(responses):
                        with self.assertRaisesRegex(ValueError, expected_error):
                            download_release.fetch_release(self.tag, Path(directory) / "dataset")

    def test_rejects_mismatched_server_digest_for_parquet_asset(self):
        release = copy.deepcopy(self.release)
        parquet_asset = next(
            asset for asset in release["assets"]
            if asset["name"] == "matches-part-00000.parquet"
        )
        parquet_asset["digest"] = "sha256:" + "0" * 64
        responses = dict(self.responses)
        responses[self.api_url] = json.dumps(release).encode("utf-8")

        with tempfile.TemporaryDirectory() as directory:
            with self.install_responses(responses):
                with self.assertRaisesRegex(ValueError, "digest mismatch: matches-part-00000.parquet"):
                    download_release.fetch_release(self.tag, Path(directory) / "dataset")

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

    def test_rejects_asset_url_bound_to_a_different_tag(self):
        release = copy.deepcopy(self.release)
        release["assets"][0]["browser_download_url"] = (
            f"https://github.com/{download_release.REPOSITORY}/releases/download/other-tag/"
            f"{release['assets'][0]['name']}"
        )
        responses = dict(self.responses)
        responses[self.api_url] = json.dumps(release).encode("utf-8")
        with tempfile.TemporaryDirectory() as directory:
            with self.install_responses(responses):
                with self.assertRaisesRegex(ValueError, "exact release tag"):
                    download_release.fetch_release(self.tag, Path(directory) / "dataset")

    def test_rejects_release_inventory_that_differs_from_distribution_manifest(self):
        release = copy.deepcopy(self.release)
        release["assets"].append({
            "name": "unexpected.txt",
            "size": 1,
            "digest": "sha256:" + "e" * 64,
            "browser_download_url": download_release.expected_asset_url(self.tag, "unexpected.txt"),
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
                asset["digest"] = "sha256:" + sha256_bytes(sums_bytes)
        responses = dict(self.responses)
        responses[self.api_url] = json.dumps(release).encode("utf-8")
        responses[self.download_urls["SHA256SUMS"]] = sums_bytes
        with tempfile.TemporaryDirectory() as directory:
            with self.install_responses(responses):
                with self.assertRaisesRegex(ValueError, "SHA256SUMS inventory mismatch"):
                    download_release.fetch_release(self.tag, Path(directory) / "dataset")

    def test_rejects_source_workflow_run_identity_mismatch(self):
        for field, value in (
            ("head_sha", "d" * 40),
            ("conclusion", "failure"),
            ("path", ".github/workflows/other.yml"),
            ("event", "pull_request"),
            ("head_branch", "work/plan06-stale-branch"),
            ("head_branch", "work/plan07-historical-pvp-workpackage-a-untrusted"),
            ("head_branch", "work/plan07-historical-pvp-workpackage-a/extra"),
        ):
            with self.subTest(field=field):
                run = copy.deepcopy(self.source_run)
                run[field] = value
                responses = dict(self.responses)
                responses[self.run_url] = json.dumps(run).encode("utf-8")
                with tempfile.TemporaryDirectory() as directory:
                    with self.install_responses(responses):
                        with self.assertRaisesRegex(ValueError, "source workflow run does not match"):
                            download_release.fetch_release(self.tag, Path(directory) / "dataset")

    def test_rejects_release_target_commit_that_differs_from_source_head(self):
        release = copy.deepcopy(self.release)
        release["target_commitish"] = "d" * 40
        responses = dict(self.responses)
        responses[self.api_url] = json.dumps(release).encode("utf-8")
        with tempfile.TemporaryDirectory() as directory:
            with self.install_responses(responses):
                with self.assertRaisesRegex(ValueError, "target commit does not match"):
                    download_release.fetch_release(self.tag, Path(directory) / "dataset")

    def test_rejects_unpinned_source_archive_identity(self):
        distribution = copy.deepcopy(self.distribution)
        distribution["source_archive_sha256"] = "a" * 64
        distribution_bytes = (
            json.dumps(distribution, sort_keys=True, indent=2) + "\n"
        ).encode("utf-8")
        sums = dict(self.checksum_targets)
        sums["distribution_manifest.json"] = distribution_bytes
        sums_bytes = "".join(
            f"{sha256_bytes(payload)}  {relative}\n"
            for relative, payload in sorted(sums.items())
        ).encode("utf-8")
        release = copy.deepcopy(self.release)
        for asset in release["assets"]:
            if asset["name"] == "distribution_manifest.json":
                asset["size"] = len(distribution_bytes)
                asset["digest"] = "sha256:" + sha256_bytes(distribution_bytes)
            elif asset["name"] == "SHA256SUMS":
                asset["size"] = len(sums_bytes)
                asset["digest"] = "sha256:" + sha256_bytes(sums_bytes)
        responses = dict(self.responses)
        responses[self.api_url] = json.dumps(release).encode("utf-8")
        responses[self.download_urls["distribution_manifest.json"]] = distribution_bytes
        responses[self.download_urls["SHA256SUMS"]] = sums_bytes
        with tempfile.TemporaryDirectory() as directory:
            with self.install_responses(responses):
                with self.assertRaisesRegex(ValueError, "does not match the pinned corpus"):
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
                asset["digest"] = "sha256:" + sha256_bytes(distribution_bytes)
            elif asset["name"] == "SHA256SUMS":
                asset["size"] = len(sums_bytes)
                asset["digest"] = "sha256:" + sha256_bytes(sums_bytes)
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
                with self.assertRaisesRegex(ValueError, "digest mismatch: matches-part-00000.parquet"):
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
