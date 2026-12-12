#!/usr/bin/env python3
"""Fetch and verify every public asset in a VEYRA historical dataset release."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path, PurePosixPath
from typing import Any

REPOSITORY = "AEG-1/veyra-model"
USER_AGENT = "veyra-historical-pvp-dataset-fetcher/1.2"
REQUIRED_METADATA = {"distribution_manifest.json", "SHA256SUMS", "README.md"}
SHA256_PATTERN = re.compile(r"[0-9a-f]{64}")
SERVER_SHA256_PATTERN = re.compile(r"sha256:[0-9a-f]{64}")
SHA1_PATTERN = re.compile(r"[0-9a-f]{40}")
TAG_PATTERN = re.compile(r"[A-Za-z0-9._-]{1,80}")
PINNED_SOURCE_ARCHIVE_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
SOURCE_WORKFLOW_PATH = ".github/workflows/engine-validation.yml"
ALLOWED_SOURCE_BRANCH = "work/plan07-historical-pvp-workpackage-a"
ALLOWED_REDIRECT_HOSTS = {
    "api.github.com",
    "github.com",
    "release-assets.githubusercontent.com",
}


def validate_allowed_https_url(url: str, *, redirect: bool = False) -> None:
    parsed = urllib.parse.urlparse(url)
    try:
        valid_port = parsed.port in (None, 443)
    except ValueError:
        valid_port = False
    valid = (
        parsed.scheme == "https"
        and parsed.hostname in ALLOWED_REDIRECT_HOSTS
        and parsed.username is None
        and parsed.password is None
        and valid_port
    )
    if not valid:
        if redirect:
            raise ValueError("Public release request redirected to an unexpected host")
        raise ValueError("Public release requests must use an allowed HTTPS host")


class AllowlistedRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Reject untrusted redirects and never forward API credentials to another host."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urllib.parse.urljoin(req.full_url, newurl)
        validate_allowed_https_url(target, redirect=True)
        redirected = super().redirect_request(req, fp, code, msg, headers, target)
        source_host = urllib.parse.urlparse(req.full_url).hostname
        target_host = urllib.parse.urlparse(target).hostname
        if source_host != target_host:
            redirected.remove_header("Authorization")
        return redirected


def github_api_bearer_token() -> str | None:
    """Return an optional read-only token for GitHub API metadata requests."""
    token = (os.environ.get("VEYRA_GITHUB_API_TOKEN")
             or os.environ.get("GITHUB_TOKEN")
             or os.environ.get("GH_TOKEN"))
    return token.strip() if isinstance(token, str) and token.strip() else None


def request(url: str, *, bearer_token: str | None = None):
    """Make an allowlisted HTTPS GET; bearer tokens are restricted to api.github.com.

    The streamed release-asset downloader calls this without a token, so the
    archive byte request remains anonymous even when release metadata is fetched
    with a workflow's read-only GitHub token to avoid anonymous API rate limits.
    """
    validate_allowed_https_url(url)
    headers = {"User-Agent": USER_AGENT}
    if bearer_token is not None:
        parsed = urllib.parse.urlparse(url)
        if parsed.hostname != "api.github.com":
            raise ValueError("A GitHub bearer token may only be sent to api.github.com")
        if not isinstance(bearer_token, str) or not bearer_token.strip():
            raise ValueError("GitHub bearer token must be a non-empty string")
        headers["Authorization"] = f"Bearer {bearer_token.strip()}"
    req = urllib.request.Request(url, headers=headers)
    opener = urllib.request.build_opener(AllowlistedRedirectHandler())
    response = opener.open(req, timeout=60)
    # Defense in depth: the redirect handler enforces this before each hop.
    try:
        validate_allowed_https_url(response.geturl(), redirect=True)
    except ValueError:
        response.close()
        raise
    return response


def download(url: str, destination: Path) -> tuple[int, str]:
    destination.parent.mkdir(parents=True, exist_ok=True)
    digest, size = hashlib.sha256(), 0
    with request(url) as response, destination.open("wb") as output:
        while True:
            chunk = response.read(8 * 1024 * 1024)
            if not chunk:
                break
            output.write(chunk)
            digest.update(chunk)
            size += len(chunk)
    return size, digest.hexdigest()


def safe_relative_path(relative: str) -> PurePosixPath:
    if not isinstance(relative, str) or not relative or "\\" in relative:
        raise ValueError(f"Unsafe release path: {relative!r}")
    pure = PurePosixPath(relative)
    if (
        pure.is_absolute()
        or not pure.parts
        or any(part in {".", ".."} for part in pure.parts)
        or pure.as_posix() != relative
    ):
        raise ValueError(f"Unsafe release path: {relative!r}")
    return pure


def safe_destination(root: Path, relative: str) -> Path:
    pure = safe_relative_path(relative)
    target = root.joinpath(*pure.parts)
    if root.resolve() not in target.resolve().parents:
        raise ValueError(f"Release path escapes output directory: {relative!r}")
    return target


def parse_sha256sums(content: str) -> dict[str, str]:
    if not isinstance(content, str) or not content:
        raise ValueError("SHA256SUMS is empty or invalid")
    checksums: dict[str, str] = {}
    for line_number, line in enumerate(content.splitlines(), 1):
        match = re.fullmatch(r"([0-9a-f]{64})  (.+)", line)
        if not match:
            raise ValueError(f"Malformed SHA256SUMS line {line_number}")
        digest, relative = match.groups()
        safe_relative_path(relative)
        if relative in checksums:
            raise ValueError(f"Duplicate SHA256SUMS path: {relative}")
        checksums[relative] = digest
    if not checksums:
        raise ValueError("SHA256SUMS contains no entries")
    return checksums


def expected_asset_url(tag: str, name: str) -> str:
    encoded_tag = urllib.parse.quote(tag, safe="")
    encoded_name = urllib.parse.quote(name, safe="")
    return (
        f"https://github.com/{REPOSITORY}/releases/download/"
        f"{encoded_tag}/{encoded_name}"
    )


def index_release_assets(raw_assets: Any, tag: str) -> dict[str, dict[str, Any]]:
    if not isinstance(raw_assets, list):
        raise ValueError("GitHub release asset inventory is missing")
    indexed: dict[str, dict[str, Any]] = {}
    for item in raw_assets:
        if not isinstance(item, dict):
            raise ValueError("GitHub release asset entry is invalid")
        name = item.get("name")
        size = item.get("size")
        url = item.get("browser_download_url")
        if not isinstance(name, str) or not name or name in indexed:
            raise ValueError("GitHub release asset names are missing, invalid or duplicated")
        if type(size) is not int or size < 0:
            raise ValueError(f"GitHub release asset size is invalid: {name}")
        if not isinstance(url, str) or url != expected_asset_url(tag, name):
            raise ValueError(f"GitHub release asset URL is not bound to the exact release tag: {name}")
        server_digest = item.get("digest")
        if not isinstance(server_digest, str) or not SERVER_SHA256_PATTERN.fullmatch(server_digest):
            raise ValueError(f"GitHub release asset SHA-256 digest is missing or malformed: {name}")
        indexed[name] = item
    return indexed



def verify_downloaded_asset_digest(
    name: str, downloaded_sha256: str, server_asset: dict[str, Any]
) -> None:
    """Bind downloaded bytes to GitHub's independent server-side asset digest."""
    server_digest = server_asset.get("digest")
    if not isinstance(server_digest, str) or not SERVER_SHA256_PATTERN.fullmatch(server_digest):
        raise ValueError(f"GitHub release asset SHA-256 digest is missing or malformed: {name}")
    if downloaded_sha256 != server_digest.removeprefix("sha256:"):
        raise ValueError(f"GitHub release asset SHA-256 digest mismatch: {name}")

def validate_distribution_assets(raw_assets: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_assets, list):
        raise ValueError("Distribution manifest asset inventory is missing")
    validated: list[dict[str, Any]] = []
    names, paths = set(), set()
    required_kinds = {"parser_manifest", "coverage_report"}
    kind_counts: dict[str, int] = {}
    for item in raw_assets:
        if not isinstance(item, dict):
            raise ValueError("Distribution manifest asset entry is invalid")
        name, relative = item.get("name"), item.get("path")
        size, digest, kind = item.get("bytes"), item.get("sha256"), item.get("kind")
        if not isinstance(name, str) or not name or name in names or name in REQUIRED_METADATA:
            raise ValueError("Distribution manifest asset names are missing, invalid or duplicated")
        if not isinstance(kind, str) or not kind:
            raise ValueError(f"Distribution manifest asset kind is missing: {name}")
        pure = safe_relative_path(relative)
        if pure.name != name or relative in paths:
            raise ValueError(f"Distribution manifest asset path/name is invalid or duplicated: {name}")
        if type(size) is not int or size < 0:
            raise ValueError(f"Distribution manifest asset size is invalid: {name}")
        if not isinstance(digest, str) or not SHA256_PATTERN.fullmatch(digest):
            raise ValueError(f"Distribution manifest asset SHA-256 is invalid: {name}")
        names.add(name)
        paths.add(relative)
        kind_counts[kind] = kind_counts.get(kind, 0) + 1
        validated.append(item)

    if not validated:
        raise ValueError("Distribution manifest contains no downloadable assets")
    if any(kind_counts.get(kind, 0) != 1 for kind in required_kinds):
        raise ValueError("Distribution manifest must contain exactly one parser manifest and coverage report")
    by_kind = {item["kind"]: item for item in validated if item["kind"] in required_kinds}
    if by_kind["parser_manifest"]["name"] != "manifest.json" or by_kind["parser_manifest"]["path"] != "metadata/manifest.json":
        raise ValueError("Parser manifest asset path/name is not canonical")
    if by_kind["coverage_report"]["name"] != "coverage_report.md" or by_kind["coverage_report"]["path"] != "metadata/coverage_report.md":
        raise ValueError("Coverage report asset path/name is not canonical")
    return validated


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def validate_source_run(run: Any, distribution: dict[str, Any]) -> dict[str, Any]:
    run_id = distribution.get("source_workflow_run_id")
    head_sha = distribution.get("source_workflow_head_sha")
    if type(run_id) is not int or run_id <= 0:
        raise ValueError("Distribution source workflow run ID is invalid")
    if not isinstance(head_sha, str) or not SHA1_PATTERN.fullmatch(head_sha):
        raise ValueError("Distribution source workflow head SHA is invalid")
    if not isinstance(run, dict):
        raise ValueError("GitHub source workflow run response is invalid")
    if (
        run.get("id") != run_id
        or run.get("status") != "completed"
        or run.get("conclusion") != "success"
        or run.get("head_sha") != head_sha
        or run.get("path") != SOURCE_WORKFLOW_PATH
        or run.get("event") not in {"push", "workflow_dispatch"}
        or run.get("head_branch") not in {"main", ALLOWED_SOURCE_BRANCH}
    ):
        raise ValueError("source workflow run does not match the guarded publisher identity")
    return run


def validate_published_release_identity(
    release: dict[str, Any], distribution: dict[str, Any], run: dict[str, Any],
) -> None:
    tag = distribution["release_tag"]
    expected_release_url = f"https://github.com/{REPOSITORY}/releases/tag/{urllib.parse.quote(tag, safe='')}"
    if release.get("html_url") != expected_release_url:
        raise ValueError("Published release URL does not match the exact release tag")
    if release.get("target_commitish") != distribution["source_workflow_head_sha"]:
        raise ValueError("Published release target commit does not match the source workflow head")
    if run.get("head_sha") != distribution["source_workflow_head_sha"]:
        raise ValueError("Source workflow head does not match the distribution manifest")


def validate_source_artifact_identity(
    distribution: dict[str, Any],
    parser_manifest: Any,
    parser_manifest_sha256: str,
    coverage_report_sha256: str,
    readme_text: str,
) -> None:
    source_archive_sha256 = distribution.get("source_archive_sha256")
    source_manifest_sha256 = distribution.get("source_manifest_sha256")
    source_report_sha256 = distribution.get("source_coverage_report_sha256")
    for name, value in (
        ("source archive", source_archive_sha256),
        ("source parser manifest", source_manifest_sha256),
        ("source coverage report", source_report_sha256),
    ):
        if not isinstance(value, str) or not SHA256_PATTERN.fullmatch(value):
            raise ValueError(f"Distribution {name} SHA-256 is invalid")

    if source_archive_sha256 != PINNED_SOURCE_ARCHIVE_SHA256:
        raise ValueError("Distribution source archive SHA-256 does not match the pinned corpus")
    if parser_manifest_sha256 != source_manifest_sha256:
        raise ValueError("Downloaded parser manifest SHA-256 disagrees with the distribution manifest")
    if coverage_report_sha256 != source_report_sha256:
        raise ValueError("Downloaded coverage report SHA-256 disagrees with the distribution manifest")
    if not isinstance(parser_manifest, dict) or parser_manifest.get("schema") != "veyra.historical_pvp_corpus_manifest.v1":
        raise ValueError("Downloaded parser manifest schema is invalid")

    archive = parser_manifest.get("archive")
    if (
        not isinstance(archive, dict)
        or archive.get("sha256") != source_archive_sha256
        or archive.get("crc_verified") is not True
        or archive.get("crc_verified_member_count") != archive.get("member_count")
        or archive.get("ndjson_shard_count") != 20
    ):
        raise ValueError("Parser manifest archive identity/integrity does not match the distribution manifest")

    report = parser_manifest.get("coverage_report")
    if not isinstance(report, dict) or report.get("sha256") != source_report_sha256:
        raise ValueError("Parser manifest coverage-report identity disagrees with the distribution manifest")

    totals = distribution.get("totals")
    if not isinstance(totals, dict) or totals != parser_manifest.get("totals"):
        raise ValueError("Distribution totals do not match the pinned parser manifest")
    valid_rows = totals.get("valid_rows")
    if type(valid_rows) is not int or valid_rows <= 0:
        raise ValueError("Distribution valid-row total is invalid")

    source_run_id = distribution["source_workflow_run_id"]
    source_head_sha = distribution["source_workflow_head_sha"]
    required_readme_lines = (
        f"- Release: {distribution['release_tag']}",
        f"- Source archive SHA-256: {source_archive_sha256}",
        f"- Full-corpus workflow run: {source_run_id}",
        f"- Parser/workflow commit: {source_head_sha}",
        f"- Total valid rows: {valid_rows}",
    )
    readme_lines = set(readme_text.splitlines())
    if any(line not in readme_lines for line in required_readme_lines):
        raise ValueError("Public README source/run/archive identity disagrees with the distribution manifest")


def fetch_release(tag: str, output: Path) -> dict[str, Any]:
    if not isinstance(tag, str) or not TAG_PATTERN.fullmatch(tag):
        raise ValueError("Release tag contains unsupported characters")
    output = Path(output)
    if output.exists():
        raise FileExistsError(f"Output directory already exists: {output}")

    encoded_tag = urllib.parse.quote(tag, safe="")
    api_url = f"https://api.github.com/repos/{REPOSITORY}/releases/tags/{encoded_tag}"
    with request(api_url, bearer_token=github_api_bearer_token()) as response:
        release = json.loads(response.read().decode("utf-8"))

    if not isinstance(release, dict) or release.get("tag_name") != tag:
        raise ValueError("GitHub returned a release for a different tag")
    if release.get("draft") is not False or not release.get("published_at"):
        raise ValueError("Release is not publicly published")
    assets = index_release_assets(release.get("assets"), tag)
    missing = sorted(REQUIRED_METADATA - set(assets))
    if missing:
        raise ValueError("Release is missing required metadata assets: " + ", ".join(missing))

    output.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f".{output.name}.partial-", dir=output.parent))
    try:
        sums_path = staging / "SHA256SUMS"
        sums_size, _ = download(assets["SHA256SUMS"]["browser_download_url"], sums_path)
        if sums_size != assets["SHA256SUMS"]["size"]:
            raise ValueError("Downloaded SHA256SUMS size does not match GitHub release metadata")
        sums_digest = sha256_file(sums_path)
        verify_downloaded_asset_digest("SHA256SUMS", sums_digest, assets["SHA256SUMS"])
        sums = parse_sha256sums(sums_path.read_text(encoding="utf-8"))

        dist_path = staging / "distribution_manifest.json"
        dist_size, dist_digest = download(
            assets["distribution_manifest.json"]["browser_download_url"], dist_path
        )
        if dist_size != assets["distribution_manifest.json"]["size"]:
            raise ValueError("Distribution manifest size does not match GitHub release metadata")
        verify_downloaded_asset_digest(
            "distribution_manifest.json", dist_digest, assets["distribution_manifest.json"]
        )
        if dist_digest != sums.get("distribution_manifest.json"):
            raise ValueError("Distribution manifest SHA-256 mismatch")
        distribution = json.loads(dist_path.read_text(encoding="utf-8"))
        if not isinstance(distribution, dict):
            raise ValueError("Distribution manifest is invalid")
        if distribution.get("schema") != "veyra.historical_pvp_distribution_manifest.v1":
            raise ValueError("Unsupported distribution manifest schema")
        if distribution.get("release_tag") != tag or distribution.get("repository") != REPOSITORY:
            raise ValueError("Distribution manifest release identity mismatch")

        run_id = distribution.get("source_workflow_run_id")
        if type(run_id) is not int or run_id <= 0:
            raise ValueError("Distribution source workflow run ID is invalid")
        run_url = f"https://api.github.com/repos/{REPOSITORY}/actions/runs/{run_id}"
        with request(run_url, bearer_token=github_api_bearer_token()) as response:
            source_run = json.loads(response.read().decode("utf-8"))
        source_run = validate_source_run(source_run, distribution)
        validate_published_release_identity(release, distribution, source_run)

        manifest_assets = validate_distribution_assets(distribution.get("assets"))
        expected_names = REQUIRED_METADATA | {item["name"] for item in manifest_assets}
        if set(assets) != expected_names:
            missing_names = sorted(expected_names - set(assets))
            unexpected_names = sorted(set(assets) - expected_names)
            raise ValueError(
                "Release asset inventory mismatch; "
                f"missing={missing_names}, unexpected={unexpected_names}"
            )
        expected_checksum_paths = {
            "distribution_manifest.json",
            "README.md",
            *(item["path"] for item in manifest_assets),
        }
        if set(sums) != expected_checksum_paths:
            missing_paths = sorted(expected_checksum_paths - set(sums))
            unexpected_paths = sorted(set(sums) - expected_checksum_paths)
            raise ValueError(
                "SHA256SUMS inventory mismatch; "
                f"missing={missing_paths}, unexpected={unexpected_paths}"
            )

        readme_path = staging / "README.md"
        readme_size, readme_digest = download(
            assets["README.md"]["browser_download_url"], readme_path
        )
        if readme_size != assets["README.md"]["size"]:
            raise ValueError("README size does not match GitHub release metadata")
        verify_downloaded_asset_digest("README.md", readme_digest, assets["README.md"])
        if readme_digest != sums["README.md"]:
            raise ValueError("README SHA-256 mismatch")

        verified_items = [
            {
                "name": "distribution_manifest.json",
                "path": "distribution_manifest.json",
                "bytes": dist_size,
                "sha256": dist_digest,
            },
            {
                "name": "SHA256SUMS",
                "path": "SHA256SUMS",
                "bytes": sums_size,
                "sha256": sha256_file(sums_path),
            },
            {
                "name": "README.md",
                "path": "README.md",
                "bytes": readme_size,
                "sha256": readme_digest,
            },
        ]
        verified_by_name: dict[str, dict[str, Any]] = {}

        for item in manifest_assets:
            name, relative = item["name"], item["path"]
            github_asset = assets[name]
            if github_asset["size"] != item["bytes"]:
                raise ValueError(f"GitHub asset size disagrees with manifest: {name}")
            target = safe_destination(staging, relative)
            size, digest = download(github_asset["browser_download_url"], target)
            verify_downloaded_asset_digest(name, digest, github_asset)
            if size != item["bytes"] or digest != item["sha256"]:
                raise ValueError(f"Downloaded asset failed size/SHA-256 verification: {name}")
            if digest != sums[relative]:
                raise ValueError(f"SHA256SUMS disagrees for {name}")
            verified = {
                "name": name, "path": relative, "bytes": size, "sha256": digest,
            }
            verified_items.append(verified)
            verified_by_name[name] = verified

        parser_manifest_path = staging / "metadata" / "manifest.json"
        coverage_report_path = staging / "metadata" / "coverage_report.md"
        parser_manifest = json.loads(parser_manifest_path.read_text(encoding="utf-8"))
        validate_source_artifact_identity(
            distribution,
            parser_manifest,
            verified_by_name["manifest.json"]["sha256"],
            verified_by_name["coverage_report.md"]["sha256"],
            readme_path.read_text(encoding="utf-8"),
        )

        # Keep a convenient copy of the checksum index beside the downloaded metadata.
        metadata_sums = staging / "metadata" / "SHA256SUMS"
        metadata_sums.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(sums_path, metadata_sums)
        staging.rename(output)

        totals = distribution["totals"]
        return {
            "schema": "veyra.historical_pvp_public_release_access_receipt.v1",
            "repository": REPOSITORY,
            "release_tag": tag,
            "release_url": release.get("html_url"),
            "published_at": release.get("published_at"),
            "verification": "anonymous_https_download",
            "source_workflow_run_id": distribution["source_workflow_run_id"],
            "source_workflow_event": source_run["event"],
            "source_workflow_branch": source_run["head_branch"],
            "source_workflow_head_sha": distribution["source_workflow_head_sha"],
            "source_archive_sha256": distribution["source_archive_sha256"],
            "source_manifest_sha256": distribution["source_manifest_sha256"],
            "source_coverage_report_sha256": distribution["source_coverage_report_sha256"],
            "valid_rows": totals["valid_rows"],
            "verified_asset_count": len(verified_items),
            "verified_asset_bytes": sum(item["bytes"] for item in verified_items),
            "assets": sorted(verified_items, key=lambda item: item["name"]),
            "download_directory": str(output),
        }
    except Exception:
        shutil.rmtree(staging, ignore_errors=True)
        raise


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", required=True, help="Exact immutable public GitHub Release tag")
    parser.add_argument("--output", type=Path, default=Path("veyra-historical-pvp"))
    parser.add_argument(
        "--receipt",
        type=Path,
        help="Optional path for a compact JSON receipt of anonymously verified release assets",
    )
    args = parser.parse_args()
    receipt = fetch_release(args.tag, args.output)
    if args.receipt:
        args.receipt.parent.mkdir(parents=True, exist_ok=True)
        args.receipt.write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(
        f"Downloaded and anonymously verified {receipt['verified_asset_count']} "
        f"assets ({receipt['verified_asset_bytes']} bytes) from {args.tag} into {args.output}"
    )
    if args.receipt:
        print(f"Verification receipt: {args.receipt}")
    print("Parquet families are under parquet/<family>/ and can be read as PyArrow datasets.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
