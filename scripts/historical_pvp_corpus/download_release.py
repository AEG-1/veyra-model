#!/usr/bin/env python3
"""Fetch and checksum-verify every asset in a public VEYRA historical dataset release."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path, PurePosixPath
from typing import Any

REPOSITORY = "AEG-1/veyra-model"
USER_AGENT = "veyra-historical-pvp-dataset-fetcher/1.1"
REQUIRED_METADATA = {"distribution_manifest.json", "SHA256SUMS", "README.md"}
SHA256_PATTERN = re.compile(r"[0-9a-f]{64}")
TAG_PATTERN = re.compile(r"[A-Za-z0-9._-]{1,80}")


def request(url: str):
    """Make an unauthenticated HTTPS GET; public access is part of the verification."""
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError("Release requests must use HTTPS")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    return urllib.request.urlopen(req, timeout=60)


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


def index_release_assets(raw_assets: Any) -> dict[str, dict[str, Any]]:
    if not isinstance(raw_assets, list):
        raise ValueError("GitHub release asset inventory is missing")
    indexed: dict[str, dict[str, Any]] = {}
    prefix = f"https://github.com/{REPOSITORY}/releases/download/"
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
        if not isinstance(url, str) or not url.startswith(prefix):
            raise ValueError(f"GitHub release asset URL is invalid: {name}")
        indexed[name] = item
    return indexed


def validate_distribution_assets(raw_assets: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_assets, list):
        raise ValueError("Distribution manifest asset inventory is missing")
    validated: list[dict[str, Any]] = []
    names, paths = set(), set()
    for item in raw_assets:
        if not isinstance(item, dict):
            raise ValueError("Distribution manifest asset entry is invalid")
        name, relative = item.get("name"), item.get("path")
        size, digest = item.get("bytes"), item.get("sha256")
        if not isinstance(name, str) or not name or name in names or name in REQUIRED_METADATA:
            raise ValueError("Distribution manifest asset names are missing, invalid or duplicated")
        pure = safe_relative_path(relative)
        if pure.name != name or relative in paths:
            raise ValueError(f"Distribution manifest asset path/name is invalid or duplicated: {name}")
        if type(size) is not int or size < 0:
            raise ValueError(f"Distribution manifest asset size is invalid: {name}")
        if not isinstance(digest, str) or not SHA256_PATTERN.fullmatch(digest):
            raise ValueError(f"Distribution manifest asset SHA-256 is invalid: {name}")
        names.add(name)
        paths.add(relative)
        validated.append(item)
    if not validated:
        raise ValueError("Distribution manifest contains no downloadable assets")
    return validated


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def fetch_release(tag: str, output: Path) -> dict[str, Any]:
    if not isinstance(tag, str) or not TAG_PATTERN.fullmatch(tag):
        raise ValueError("Release tag contains unsupported characters")
    output = Path(output)
    if output.exists():
        raise FileExistsError(f"Output directory already exists: {output}")

    encoded_tag = urllib.parse.quote(tag, safe="")
    api_url = f"https://api.github.com/repos/{REPOSITORY}/releases/tags/{encoded_tag}"
    with request(api_url) as response:
        release = json.loads(response.read().decode("utf-8"))

    if not isinstance(release, dict) or release.get("tag_name") != tag:
        raise ValueError("GitHub returned a release for a different tag")
    if release.get("draft") is not False or not release.get("published_at"):
        raise ValueError("Release is not publicly published")
    assets = index_release_assets(release.get("assets"))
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
        sums = parse_sha256sums(sums_path.read_text(encoding="utf-8"))

        dist_path = staging / "distribution_manifest.json"
        dist_size, dist_digest = download(
            assets["distribution_manifest.json"]["browser_download_url"], dist_path
        )
        if dist_size != assets["distribution_manifest.json"]["size"]:
            raise ValueError("Distribution manifest size does not match GitHub release metadata")
        if dist_digest != sums.get("distribution_manifest.json"):
            raise ValueError("Distribution manifest SHA-256 mismatch")
        distribution = json.loads(dist_path.read_text(encoding="utf-8"))
        if not isinstance(distribution, dict):
            raise ValueError("Distribution manifest is invalid")
        if distribution.get("schema") != "veyra.historical_pvp_distribution_manifest.v1":
            raise ValueError("Unsupported distribution manifest schema")
        if distribution.get("release_tag") != tag or distribution.get("repository") != REPOSITORY:
            raise ValueError("Distribution manifest release identity mismatch")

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

        for item in manifest_assets:
            name, relative = item["name"], item["path"]
            github_asset = assets[name]
            if github_asset["size"] != item["bytes"]:
                raise ValueError(f"GitHub asset size disagrees with manifest: {name}")
            target = safe_destination(staging, relative)
            size, digest = download(github_asset["browser_download_url"], target)
            if size != item["bytes"] or digest != item["sha256"]:
                raise ValueError(f"Downloaded asset failed size/SHA-256 verification: {name}")
            if digest != sums[relative]:
                raise ValueError(f"SHA256SUMS disagrees for {name}")
            verified_items.append({
                "name": name, "path": relative, "bytes": size, "sha256": digest,
            })

        # Keep a convenient copy of the checksum index beside the downloaded metadata.
        metadata_sums = staging / "metadata" / "SHA256SUMS"
        metadata_sums.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(sums_path, metadata_sums)
        staging.rename(output)

        totals = distribution.get("totals")
        valid_rows = totals.get("valid_rows") if isinstance(totals, dict) else None
        return {
            "schema": "veyra.historical_pvp_public_release_access_receipt.v1",
            "repository": REPOSITORY,
            "release_tag": tag,
            "release_url": release.get("html_url"),
            "published_at": release.get("published_at"),
            "verification": "anonymous_https_download",
            "source_workflow_run_id": distribution.get("source_workflow_run_id"),
            "source_workflow_head_sha": distribution.get("source_workflow_head_sha"),
            "source_archive_sha256": distribution.get("source_archive_sha256"),
            "valid_rows": valid_rows,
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
