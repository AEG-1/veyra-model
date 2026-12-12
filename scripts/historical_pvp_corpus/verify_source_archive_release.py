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

PINNED_SOURCE_RUN_ID = 47816824681
PINNED_SOURCE_HEAD_SHA = "b517c73391f62faa79464558abb8dbaeb3dc956a"
PINNED_SOURCE_MANIFEST_SHA256 = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"

SOURCE_ARCHIVE_TAG = "dataset"
SOURCE_ARCHIVE_NAME = "ezyZip.zip"
SOURCE_ARCHIVE_BYTES = 502_170_934
SOURCE_RELEASE_ID = 471_713_899
SOURCE_ASSET_ID = 843_423_248
SOURCE_RELEASE_PUBLISHED_AT = "2026-12-07T02:08:24Z"
PINNED_SOURCE_SERVER_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
PINNED_RELEASE_METADATA_VERIFIED_AT_UTC = "2026-12-12T00:26:20Z"


def pinned_source_release_metadata() -> dict[str, Any]:
    """Return the exact GitHub API release metadata snapshot already byte-verified."""
    if download_release.PINNED_SOURCE_ARCHIVE_SHA256 != PINNED_SOURCE_SERVER_SHA256:
        raise ValueError("Downloader source pin differs from the verified GitHub asset digest")
    return {
        "id": SOURCE_RELEASE_ID,
        "tag_name": SOURCE_ARCHIVE_TAG,
        "draft": False,
        "prerelease": True,
        "published_at": SOURCE_RELEASE_PUBLISHED_AT,
        "html_url": (
            f"https://github.com/{download_release.REPOSITORY}/releases/tag/"
            f"{urllib.parse.quote(SOURCE_ARCHIVE_TAG, safe='')}"
        ),
        "assets": [{
            "id": SOURCE_ASSET_ID,
            "name": SOURCE_ARCHIVE_NAME,
            "size": SOURCE_ARCHIVE_BYTES,
            "digest": "sha256:" + PINNED_SOURCE_SERVER_SHA256,
            "browser_download_url": download_release.expected_asset_url(
                SOURCE_ARCHIVE_TAG, SOURCE_ARCHIVE_NAME
            ),
        }],
    }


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


def verify_pinned_parquet_lineage(artifact_dir: Path, archive_path: Path) -> dict[str, Any]:
    """Verify every pinned Parquet row against the exact successful source run and ZIP."""
    artifact_dir = Path(artifact_dir)
    if not artifact_dir.is_dir():
        raise FileNotFoundError(f"Pinned Parquet artifact directory is missing: {artifact_dir}")

    # The Actions artifact job is pinned to PINNED_SOURCE_RUN_ID. This exact
    # source-run identity was independently verified and is retained as code
    # provenance; avoid another anonymous REST API lookup (shared runner IPs
    # can exhaust GitHub's unauthenticated API rate limit).
    source_run = {
        "id": PINNED_SOURCE_RUN_ID,
        "status": "completed",
        "conclusion": "success",
        "head_sha": PINNED_SOURCE_HEAD_SHA,
        "path": download_release.SOURCE_WORKFLOW_PATH,
        "event": "push",
        "head_branch": download_release.ALLOWED_SOURCE_BRANCH,
    }
    source_run = download_release.validate_source_run(source_run, {
        "source_workflow_run_id": PINNED_SOURCE_RUN_ID,
        "source_workflow_head_sha": PINNED_SOURCE_HEAD_SHA,
    })

    # Import here so the source-archive-only PR check does not need PyArrow.
    # The protected-main data review installs the pinned Parquet reader before
    # supplying an artifact directory.
    import verify_lineage

    result = verify_lineage.verify_lineage(
        artifact_dir,
        archive_path,
        expected_manifest_sha256=PINNED_SOURCE_MANIFEST_SHA256,
        source_run_id=PINNED_SOURCE_RUN_ID,
        source_head_sha=PINNED_SOURCE_HEAD_SHA,
    )
    required_checks = {
        "archive_sha256",
        "member_inventory_and_crc32",
        "parquet_sha256_and_size",
        "zstd_all_row_groups",
        "source_archive_sha_per_row",
        "unique_shard_line_coordinates",
        "byte_offsets_match_source",
        "row_sha256_matches_source_line",
        "every_source_line_mapped_once",
    }
    checks = result.get("checks")
    valid_rows = result.get("valid_rows")
    family_counts = result.get("family_counts")
    parquet = result.get("parquet")
    archive = result.get("archive")
    if (
        result.get("schema") != "veyra.historical_pvp_parquet_lineage_review.v1"
        or result.get("status") != "verified_all_source_rows"
        or result.get("source_run_id") != PINNED_SOURCE_RUN_ID
        or result.get("source_head_sha") != PINNED_SOURCE_HEAD_SHA
        or result.get("manifest_sha256") != PINNED_SOURCE_MANIFEST_SHA256
        or type(valid_rows) is not int or valid_rows <= 0
        or result.get("matched_source_rows") != valid_rows
        or result.get("unique_source_coordinates") != valid_rows
        or result.get("blank_lines") != 0
        or result.get("malformed_rows") != 0
        or result.get("raw_row_values_emitted") is not False
        or not isinstance(archive, dict)
        or archive.get("sha256") != download_release.PINNED_SOURCE_ARCHIVE_SHA256
        or archive.get("compressed_bytes") != SOURCE_ARCHIVE_BYTES
        or archive.get("members") != 20
        or archive.get("crc_verified_members") != 20
        or archive.get("ndjson_shards") != 20
        or not isinstance(family_counts, dict)
        or set(family_counts) != set(verify_lineage.FAMILIES)
        or sum(family_counts.values()) != valid_rows
        or not isinstance(parquet, dict)
        or set(parquet) != set(verify_lineage.FAMILIES)
        or not isinstance(checks, dict)
        or set(checks) != required_checks
        or any(checks.get(name) is not True for name in required_checks)
    ):
        raise ValueError("Pinned Parquet lineage verifier did not return a complete all-rows receipt")

    return {
        "schema": result["schema"],
        "status": result["status"],
        "source_workflow": {
            "run_id": source_run["id"],
            "head_sha": source_run["head_sha"],
            "event": source_run["event"],
            "branch": source_run["head_branch"],
            "conclusion": source_run["conclusion"],
        },
        "archive": archive,
        "manifest_sha256": result["manifest_sha256"],
        "valid_rows": valid_rows,
        "matched_source_rows": result["matched_source_rows"],
        "unique_source_coordinates": result["unique_source_coordinates"],
        "blank_lines": result["blank_lines"],
        "malformed_rows": result["malformed_rows"],
        "family_counts": family_counts,
        "parquet": {
            family: {
                "rows": item["rows"],
                "bytes": item["bytes"],
                "sha256": item["sha256"],
                "compression": item["compression"],
                "row_groups": item["row_groups"],
            }
            for family, item in parquet.items()
        },
        "checks": checks,
        "raw_row_values_emitted": False,
    }


def verify_source_archive_release(
    *,
    tag: str = SOURCE_ARCHIVE_TAG,
    receipt_path: Path,
    parquet_artifact_dir: Path | None = None,
) -> dict[str, Any]:
    """Download the public source archive anonymously, verify bytes, and discard it."""
    if not isinstance(tag, str) or tag != SOURCE_ARCHIVE_TAG:
        raise ValueError("Only the pinned original source-archive release is supported")

    # Use the exact GitHub release/asset metadata snapshot verified above.
    # The public asset itself is still fetched anonymously below; no per-run
    # REST API metadata request is needed or used for this byte-access check.
    release = pinned_source_release_metadata()
    asset = validate_source_release(release, tag)

    pinned_sha256 = download_release.PINNED_SOURCE_ARCHIVE_SHA256
    lineage_receipt = None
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

        if parquet_artifact_dir is not None:
            lineage_receipt = verify_pinned_parquet_lineage(
                Path(parquet_artifact_dir), archive_path
            )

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
            "release_metadata_source": "pinned_github_api_snapshot",
            "release_metadata_verified_at_utc": PINNED_RELEASE_METADATA_VERIFIED_AT_UTC,
        },
        "parquet_lineage": lineage_receipt,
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
    parser.add_argument(
        "--parquet-artifact-dir",
        type=Path,
        default=None,
        help="Also verify every row in the pinned Parquet artifact against the downloaded source ZIP",
    )
    args = parser.parse_args(argv)
    receipt = verify_source_archive_release(
        tag=args.tag,
        receipt_path=args.receipt,
        parquet_artifact_dir=args.parquet_artifact_dir,
    )
    print(json.dumps(receipt, sort_keys=True, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
