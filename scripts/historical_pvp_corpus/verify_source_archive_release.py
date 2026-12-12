#!/usr/bin/env python3
"""Verify anonymous byte access to the pinned original WP-A source archive.

The public source release is a source archive, not the later Parquet distribution
package. This verifier deliberately handles only the existing dataset release
and emits a metadata-only receipt; downloaded bytes live in a temporary directory
and are removed before the receipt is written.
"""
from __future__ import annotations

import argparse
import json
import tempfile
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import download_release

SOURCE_ARCHIVE_TAG = "dataset"
SOURCE_ARCHIVE_NAME = "ezyZip.zip"
SOURCE_ARCHIVE_BYTES = 502_170_934
SOURCE_RELEASE_ID = 471_713_899
SOURCE_ASSET_ID = 843_423_248


def validate_source_release(release: Any, tag: str) -> dict[str, Any]:
    """Validate the exact public source-release and single-asset inventory."""
    if tag != SOURCE_ARCHIVE_TAG:
        raise ValueError("Only the pinned original source-archive release is supported")
    if not isinstance(release, dict) or release.get("tag_name") != tag:
        raise ValueError("GitHub returned a different or invalid source release")
    if release.get("id") != SOURCE_RELEASE_ID:
        raise ValueError("GitHub source release ID does not match the pinned release")
    if release.get("draft") is not False or release.get("prerelease") is not True:
        raise ValueError("Pinned source release must remain a published prerelease")
    if not isinstance(release.get("published_at"), str) or not release["published_at"]:
        raise ValueError("Pinned source release has no published timestamp")

    expected_release_url = (
        f"https://github.com/{download_release.REPOSITORY}/releases/tag/"
        f"{urllib.parse.quote(tag, safe='')}"
    )
    if release.get("html_url") != expected_release_url:
        raise ValueError("Source release URL does not match the exact pinned tag")

    assets = download_release.index_release_assets(release.get("assets"), tag)
    if set(assets) != {SOURCE_ARCHIVE_NAME}:
        raise ValueError("Source release asset inventory is not the exact pinned archive")
    asset = assets[SOURCE_ARCHIVE_NAME]
    if asset.get("id") != SOURCE_ASSET_ID:
        raise ValueError("Source archive asset ID does not match the pinned asset")
    if asset.get("size") != SOURCE_ARCHIVE_BYTES:
        raise ValueError("Source archive byte size does not match the pinned source")
    pin = download_release.PINNED_SOURCE_ARCHIVE_SHA256
    download_release.verify_downloaded_asset_digest(SOURCE_ARCHIVE_NAME, pin, asset)
    return asset


def verify_source_archive_release(
    *, tag: str = SOURCE_ARCHIVE_TAG, receipt_path: Path
) -> dict[str, Any]:
    """Download the public source archive anonymously, verify bytes, and discard it."""
    if not isinstance(tag, str) or tag != SOURCE_ARCHIVE_TAG:
        raise ValueError("Only the pinned original source-archive release is supported")

    api_url = (
        f"https://api.github.com/repos/{download_release.REPOSITORY}/releases/tags/"
        f"{urllib.parse.quote(tag, safe='')}"
    )
    with download_release.request(api_url) as response:
        release = json.loads(response.read().decode("utf-8"))
    asset = validate_source_release(release, tag)

    pinned_sha256 = download_release.PINNED_SOURCE_ARCHIVE_SHA256
    with tempfile.TemporaryDirectory(prefix="veyra-wp-a-source-archive-") as directory:
        archive_path = Path(directory) / SOURCE_ARCHIVE_NAME
        downloaded_bytes, downloaded_sha256 = download_release.download(
            asset["browser_download_url"], archive_path
        )
        if downloaded_bytes != SOURCE_ARCHIVE_BYTES or archive_path.stat().st_size != SOURCE_ARCHIVE_BYTES:
            raise ValueError("Downloaded source archive size does not match the pinned source")
        download_release.verify_downloaded_asset_digest(
            SOURCE_ARCHIVE_NAME, downloaded_sha256, asset
        )
        if downloaded_sha256 != pinned_sha256:
            raise ValueError("Downloaded source archive SHA-256 does not match the parser pin")

    receipt = {
        "schema": "veyra.wp_a.source_archive_anonymous_download_receipt.v1",
        "repository": download_release.REPOSITORY,
        "release": {
            "tag": tag,
            "id": SOURCE_RELEASE_ID,
            "published_at": release["published_at"],
            "draft": False,
            "prerelease": True,
            "url": release["html_url"],
        },
        "asset": {
            "id": SOURCE_ASSET_ID,
            "name": SOURCE_ARCHIVE_NAME,
            "bytes": SOURCE_ARCHIVE_BYTES,
            "download_url": asset["browser_download_url"],
            "server_sha256": asset["digest"].removeprefix("sha256:"),
            "download_sha256": downloaded_sha256,
            "pinned_source_sha256": pinned_sha256,
        },
        "verification": {
            "method": "anonymous_https_get",
            "public_download_succeeded": True,
            "server_digest_matches_download": True,
            "download_matches_pinned_source": True,
            "byte_size_matches_release_metadata": True,
            "raw_archive_retained": False,
            "raw_archive_uploaded": False,
        },
        "verified_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
    }

    receipt_path = Path(receipt_path)
    receipt_path.parent.mkdir(parents=True, exist_ok=True)
    receipt_path.write_text(json.dumps(receipt, sort_keys=True, indent=2) + "\n", encoding="utf-8")
    return receipt


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", default=SOURCE_ARCHIVE_TAG)
    parser.add_argument("--receipt", required=True, type=Path)
    args = parser.parse_args(argv)
    receipt = verify_source_archive_release(tag=args.tag, receipt_path=args.receipt)
    print(json.dumps(receipt, sort_keys=True, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
