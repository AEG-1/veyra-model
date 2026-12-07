#!/usr/bin/env python3
"""Independently verify every Parquet source coordinate/hash against the pinned ZIP.

This is a read-only audit of an existing Actions artifact. It does not parse JSON,
classify records, rewrite Parquet, or emit source row values.
"""
from __future__ import annotations

import argparse
from array import array
import hashlib
import json
import re
import sys
import zipfile
import zlib
from pathlib import Path
from typing import Any

PINNED_ARCHIVE_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
PINNED_ARCHIVE_BYTES = 502170934
PINNED_MANIFEST_SHA256 = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
PINNED_ARCHIVE_MEMBER_COUNT = 20
PINNED_NDJSON_SHARD_COUNT = 20
ROW_HASH_DEFINITION = "SHA-256 of UTF-8 source line bytes after removing CR/LF terminators"
FAMILIES = ("logs", "matches", "turns", "raw", "misc")
FAMILY_CODES = {name: index + 1 for index, name in enumerate(FAMILIES)}
REQUIRED_COLUMNS = (
    "source_archive_sha256", "source_shard", "source_line_number",
    "source_byte_offset", "family", "row_sha256",
)


class LineageError(ValueError):
    """Raised when an artifact row cannot be tied to exactly one source line."""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def exact_int(value: Any, minimum: int = 0) -> bool:
    return type(value) is int and value >= minimum


def load_manifest(artifact_dir: Path, expected_manifest_sha256: str | None):
    manifest_path = artifact_dir / "manifest.json"
    if not manifest_path.is_file():
        raise LineageError("Full-corpus artifact is missing manifest.json")
    manifest_sha256 = sha256_file(manifest_path)
    if expected_manifest_sha256 and manifest_sha256 != expected_manifest_sha256:
        raise LineageError("Manifest SHA-256 does not match the pinned run receipt")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise LineageError("manifest.json is not valid UTF-8 JSON") from error

    archive = manifest.get("archive")
    if not isinstance(archive, dict) or archive.get("sha256") != PINNED_ARCHIVE_SHA256:
        raise LineageError("Manifest archive SHA-256 differs from the pinned source")
    if archive.get("compressed_bytes") != PINNED_ARCHIVE_BYTES:
        raise LineageError("Manifest archive byte count differs from the pinned source")
    if archive.get("crc_verified") is not True:
        raise LineageError("Manifest does not attest complete ZIP CRC verification")
    if archive.get("member_count") != PINNED_ARCHIVE_MEMBER_COUNT or archive.get("ndjson_shard_count") != PINNED_NDJSON_SHARD_COUNT:
        raise LineageError("Pinned archive member/shard count is not 20")
    if archive.get("crc_verified_member_count") != archive.get("member_count"):
        raise LineageError("Not every ZIP member has a CRC receipt")
    parser = manifest.get("parser")
    if not isinstance(parser, dict) or parser.get("row_hash_definition") != ROW_HASH_DEFINITION:
        raise LineageError("Manifest row-hash definition is absent or unexpected")

    members = manifest.get("members")
    if not isinstance(members, list) or len(members) != PINNED_ARCHIVE_MEMBER_COUNT:
        raise LineageError("Manifest member inventory is incomplete")
    member_map: dict[str, dict[str, Any]] = {}
    for member in members:
        if not isinstance(member, dict) or not isinstance(member.get("name"), str):
            raise LineageError("Manifest contains an invalid member descriptor")
        name = member["name"]
        if name in member_map or member.get("ndjson") is not True:
            raise LineageError("Manifest has duplicate names or a non-NDJSON source member")
        if member.get("crc_verified") is not True:
            raise LineageError("Manifest contains a member without a CRC receipt")
        for key in ("line_count", "valid_rows", "blank_lines", "malformed_rows", "bytes_read"):
            if not exact_int(member.get(key)):
                raise LineageError("Manifest contains an invalid per-shard count")
        if member["blank_lines"] != 0 or member["malformed_rows"] != 0:
            raise LineageError("Pinned source has unexpected blank or malformed rows")
        if member["line_count"] != member["valid_rows"]:
            raise LineageError("A source shard has unaccounted source lines")
        family_counts = member.get("family_counts")
        if not isinstance(family_counts, dict) or set(family_counts) != set(FAMILIES):
            raise LineageError("Per-shard family count inventory is incomplete")
        if any(not exact_int(family_counts.get(f)) for f in FAMILIES):
            raise LineageError("Per-shard family counts are invalid")
        if sum(family_counts.values()) != member["valid_rows"]:
            raise LineageError("Per-shard family counts do not sum to valid rows")
        member_map[name] = member

    totals = manifest.get("totals")
    if not isinstance(totals, dict):
        raise LineageError("Manifest totals are missing")
    family_totals = totals.get("family_counts")
    if not isinstance(family_totals, dict) or set(family_totals) != set(FAMILIES):
        raise LineageError("Global family inventory is incomplete")
    if any(not exact_int(family_totals.get(f)) for f in FAMILIES):
        raise LineageError("Global family counts are invalid")
    valid_rows = totals.get("valid_rows")
    if not exact_int(valid_rows, 1) or sum(family_totals.values()) != valid_rows:
        raise LineageError("Global family counts do not sum to valid rows")
    if sum(m["valid_rows"] for m in member_map.values()) != valid_rows:
        raise LineageError("Per-shard valid rows do not sum to total valid rows")
    if sum(m["bytes_read"] for m in member_map.values()) != archive.get("actual_uncompressed_bytes_read"):
        raise LineageError("Per-shard bytes read do not match archive bytes read")
    return manifest, manifest_sha256, member_map


def verify_lineage(
    artifact_dir: Path,
    archive_path: Path,
    *,
    expected_manifest_sha256: str | None = PINNED_MANIFEST_SHA256,
    source_run_id: int | None = None,
    source_head_sha: str | None = None,
) -> dict[str, Any]:
    """Verify every Parquet row's archive/shard/line/offset/hash against source ZIP."""
    artifact_dir, archive_path = Path(artifact_dir), Path(archive_path)
    if not archive_path.is_file():
        raise FileNotFoundError(archive_path)
    manifest, manifest_sha256, member_map = load_manifest(artifact_dir, expected_manifest_sha256)
    archive_meta = manifest["archive"]
    archive_sha256 = sha256_file(archive_path)
    if archive_sha256 != PINNED_ARCHIVE_SHA256 or archive_sha256 != archive_meta["sha256"]:
        raise LineageError("Downloaded ZIP SHA-256 does not match the pinned source")
    compressed_bytes = archive_path.stat().st_size
    if compressed_bytes != PINNED_ARCHIVE_BYTES or compressed_bytes != archive_meta["compressed_bytes"]:
        raise LineageError("Downloaded ZIP byte count does not match the pinned source")

    totals = manifest["totals"]
    expected_family_totals = totals["family_counts"]
    parquet_meta = manifest.get("parquet")
    if not isinstance(parquet_meta, dict) or set(parquet_meta) != set(FAMILIES):
        raise LineageError("Parquet family inventory is incomplete")

    import pyarrow.parquet as pq

    # Fixed-width indexes keep memory bounded: 42 bytes per source line rather
    # than a Python dict/tuple for each of the 7.58 million rows.
    indices: dict[str, dict[str, Any]] = {}
    for name, member in member_map.items():
        count = member["line_count"]
        indices[name] = {
            "seen": bytearray(count),
            "offsets": array("Q", [0]) * count,
            "hashes": bytearray(count * 32),
            "families": bytearray(count),
            "rows": 0,
        }

    observed_family_rows = {family: 0 for family in FAMILIES}
    parquet_receipts: dict[str, dict[str, Any]] = {}
    for family in FAMILIES:
        info = parquet_meta[family]
        if not isinstance(info, dict):
            raise LineageError(f"{family}: Parquet descriptor is invalid")
        path = info.get("path")
        if not isinstance(path, str) or Path(path).name != path:
            raise LineageError(f"{family}: Parquet path is invalid")
        parquet_path = artifact_dir / path
        if not parquet_path.is_file():
            raise LineageError(f"{family}: Parquet file is missing")
        if not exact_int(info.get("bytes")) or parquet_path.stat().st_size != info["bytes"]:
            raise LineageError(f"{family}: Parquet byte count does not match manifest")
        parquet_sha256 = sha256_file(parquet_path)
        if parquet_sha256 != info.get("sha256"):
            raise LineageError(f"{family}: Parquet SHA-256 does not match manifest")
        expected_rows = expected_family_totals[family]
        if info.get("rows") != expected_rows or info.get("compression") != "ZSTD":
            raise LineageError(f"{family}: manifest row count/compression is inconsistent")

        parquet_file = pq.ParquetFile(parquet_path)
        if parquet_file.metadata.num_rows != expected_rows:
            raise LineageError(f"{family}: physical Parquet row count is inconsistent")
        if not set(REQUIRED_COLUMNS).issubset(set(parquet_file.schema_arrow.names)):
            raise LineageError(f"{family}: required row-lineage columns are missing")
        for group_index in range(parquet_file.metadata.num_row_groups):
            group = parquet_file.metadata.row_group(group_index)
            for column_index in range(group.num_columns):
                if group.column(column_index).compression != "ZSTD":
                    raise LineageError(f"{family}: a Parquet column chunk is not ZSTD-compressed")

        for batch in parquet_file.iter_batches(batch_size=65536, columns=list(REQUIRED_COLUMNS)):
            values = [batch.column(batch.schema.get_field_index(column)).to_pylist()
                      for column in REQUIRED_COLUMNS]
            for archive_value, shard_name, line_number, byte_offset, row_family, row_hash in zip(*values):
                if archive_value != archive_sha256:
                    raise LineageError(f"{family}: row archive SHA-256 mismatch")
                if row_family != family:
                    raise LineageError(f"{family}: row is stored in the wrong family dataset")
                index = indices.get(shard_name) if isinstance(shard_name, str) else None
                if index is None:
                    raise LineageError(f"{family}: row references an unknown source shard")
                if not exact_int(line_number, 1) or line_number > len(index["seen"]):
                    raise LineageError(f"{family}: row source line number is invalid")
                if not exact_int(byte_offset):
                    raise LineageError(f"{family}: row source byte offset is invalid")
                if not isinstance(row_hash, str) or not re.fullmatch(r"[0-9a-f]{64}", row_hash):
                    raise LineageError(f"{family}: row source SHA-256 is invalid")
                position = line_number - 1
                if index["seen"][position]:
                    raise LineageError("Duplicate source shard/line coordinate across Parquet families")
                index["seen"][position] = 1
                index["offsets"][position] = byte_offset
                start = position * 32
                index["hashes"][start:start + 32] = bytes.fromhex(row_hash)
                index["families"][position] = FAMILY_CODES[family]
                index["rows"] += 1
                observed_family_rows[family] += 1

        if observed_family_rows[family] != expected_rows:
            raise LineageError(f"{family}: streamed lineage row count is incomplete")
        parquet_receipts[family] = {
            "rows": expected_rows,
            "bytes": info["bytes"],
            "sha256": parquet_sha256,
            "compression": "ZSTD",
            "row_groups": parquet_file.metadata.num_row_groups,
            "lineage_columns_present": list(REQUIRED_COLUMNS),
        }

    if observed_family_rows != expected_family_totals:
        raise LineageError("Observed Parquet family counts do not match global manifest totals")

    try:
        with zipfile.ZipFile(archive_path, "r") as archive:
            infos = [info for info in archive.infolist() if not info.is_dir()]
            actual_names = [info.filename for info in infos]
            if len(actual_names) != len(set(actual_names)):
                raise LineageError("Source ZIP contains duplicate member names")
            if set(actual_names) != set(member_map):
                raise LineageError("Source ZIP member inventory differs from the manifest")
            matched_rows = 0
            source_bytes_read = 0
            for info in infos:
                member = member_map[info.filename]
                if info.file_size != member["uncompressed_bytes"] or info.compress_size != member["compressed_bytes"]:
                    raise LineageError("ZIP member byte sizes differ from the manifest")
                if f"{info.CRC:08x}" != member["crc32"]:
                    raise LineageError("ZIP member CRC metadata differs from the manifest")
                index = indices[info.filename]
                crc = 0
                bytes_read = 0
                line_number = 0
                actual_family_counts = {family: 0 for family in FAMILIES}
                with archive.open(info, "r") as stream:
                    for raw_line in stream:
                        line_number += 1
                        crc = zlib.crc32(raw_line, crc)
                        position = line_number - 1
                        if position >= len(index["seen"]) or not index["seen"][position]:
                            raise LineageError("A source line has no Parquet row")
                        if index["offsets"][position] != bytes_read:
                            raise LineageError("Parquet byte offset differs from the source ZIP")
                        raw = raw_line.rstrip(b"\r\n")
                        if not raw.strip():
                            raise LineageError("A blank source line was not represented in the manifest")
                        digest = hashlib.sha256(raw).digest()
                        start = position * 32
                        if index["hashes"][start:start + 32] != digest:
                            raise LineageError("Parquet row SHA-256 differs from the original source line")
                        family_code = index["families"][position]
                        family_name = FAMILIES[family_code - 1] if 1 <= family_code <= len(FAMILIES) else None
                        if family_name is None:
                            raise LineageError("A source line has an invalid Parquet family code")
                        actual_family_counts[family_name] += 1
                        bytes_read += len(raw_line)
                        matched_rows += 1
                if line_number != member["line_count"]:
                    raise LineageError("Source shard physical line count differs from the manifest")
                if actual_family_counts != member["family_counts"]:
                    raise LineageError("Source shard family counts differ from the manifest")
                if index["rows"] != member["valid_rows"] or any(value == 0 for value in index["seen"]):
                    raise LineageError("Parquet source-line coordinates are incomplete")
                if bytes_read != info.file_size or bytes_read != member["uncompressed_bytes"]:
                    raise LineageError("Source ZIP member bytes read differ from the manifest")
                if f"{crc & 0xffffffff:08x}" != member["crc32"]:
                    raise LineageError("Streamed ZIP CRC-32 differs from the manifest")
                source_bytes_read += bytes_read
    except zipfile.BadZipFile as error:
        raise LineageError("Source archive is not a valid ZIP") from error

    if matched_rows != totals["valid_rows"] or source_bytes_read != archive_meta["actual_uncompressed_bytes_read"]:
        raise LineageError("Not every valid source row maps exactly once to the pinned archive")

    return {
        "schema": "veyra.historical_pvp_parquet_lineage_review.v1",
        "status": "verified_all_source_rows",
        "source_run_id": source_run_id,
        "source_head_sha": source_head_sha,
        "archive": {
            "sha256": archive_sha256,
            "compressed_bytes": compressed_bytes,
            "expanded_bytes_streamed": source_bytes_read,
            "members": len(infos),
            "crc_verified_members": len(infos),
            "ndjson_shards": len(member_map),
        },
        "manifest_sha256": manifest_sha256,
        "valid_rows": totals["valid_rows"],
        "matched_source_rows": matched_rows,
        "unique_source_coordinates": matched_rows,
        "blank_lines": totals.get("blank_lines"),
        "malformed_rows": totals.get("malformed_rows"),
        "family_counts": observed_family_rows,
        "parquet": parquet_receipts,
        "checks": {
            "archive_sha256": True,
            "member_inventory_and_crc32": True,
            "parquet_sha256_and_size": True,
            "zstd_all_row_groups": True,
            "source_archive_sha_per_row": True,
            "unique_shard_line_coordinates": True,
            "byte_offsets_match_source": True,
            "row_sha256_matches_source_line": True,
            "every_source_line_mapped_once": True,
        },
        "raw_row_values_emitted": False,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", required=True, type=Path)
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--source-run-id", type=int, default=None)
    parser.add_argument("--source-head-sha", default=None)
    parser.add_argument("--expected-manifest-sha256", default=PINNED_MANIFEST_SHA256)
    args = parser.parse_args()
    if args.source_head_sha and not re.fullmatch(r"[0-9a-f]{40}", args.source_head_sha):
        parser.error("--source-head-sha must be a lowercase 40-character commit SHA")
    try:
        result = verify_lineage(
            args.artifact_dir, args.archive,
            expected_manifest_sha256=args.expected_manifest_sha256,
            source_run_id=args.source_run_id,
            source_head_sha=args.source_head_sha,
        )
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    except (LineageError, OSError, zipfile.BadZipFile) as error:
        print(f"Lineage verification failed: {error}", file=sys.stderr)
        return 1
    print(
        f"Verified {result['matched_source_rows']} source rows across "
        f"{result['archive']['ndjson_shards']} shards; all row offsets and hashes match."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
