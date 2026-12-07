#!/usr/bin/env python3
"""Validate and package small, independently readable Parquet parts for a GitHub Release."""
from __future__ import annotations
import argparse, hashlib, json, re, shutil
from pathlib import Path
from typing import Any

PINNED_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
FAMILIES = ("matches", "turns", "logs", "raw", "misc")
DEFAULT_MAX_BYTES = 400 * 1024 * 1024
REPORT_MARKERS = (
    "perspective-stratified field coverage", "spectator", "player", "unknown",
    "match mode", "timestamp", "cursor", "source path",
)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_uploaded_asset_metadata(
    expected_assets: list[dict[str, Any]],
    actual_assets: Any,
) -> None:
    """Fail closed unless every uploaded asset has the exact locally computed SHA-256."""
    if not isinstance(expected_assets, list) or not isinstance(actual_assets, list):
        raise ValueError("Expected and uploaded release asset inventories must be lists")

    def index_assets(items: list[dict[str, Any]], label: str) -> dict[str, dict[str, Any]]:
        indexed: dict[str, dict[str, Any]] = {}
        for item in items:
            if not isinstance(item, dict):
                raise ValueError(f"{label} release asset entry is invalid")
            name = item.get("name")
            if not isinstance(name, str) or not name or name in indexed:
                raise ValueError(f"{label} release asset names are missing, invalid or duplicated")
            indexed[name] = item
        return indexed

    expected_by_name = index_assets(expected_assets, "Local")
    actual_by_name = index_assets(actual_assets, "Uploaded")
    if set(actual_by_name) != set(expected_by_name):
        raise ValueError("Release asset names do not match the locally packaged set")

    digest_pattern = re.compile(r"sha256:[0-9a-f]{64}")
    for name, expected in expected_by_name.items():
        expected_size = expected.get("size")
        expected_digest = expected.get("digest")
        actual = actual_by_name[name]
        actual_size = actual.get("size")
        actual_digest = actual.get("digest")

        if type(expected_size) is not int or expected_size < 0:
            raise ValueError(f"Local release asset metadata is invalid: {name}")
        if type(actual_size) is not int or actual_size != expected_size:
            raise ValueError(f"Release asset size mismatch: {name}")
        if not isinstance(expected_digest, str) or not digest_pattern.fullmatch(expected_digest):
            raise ValueError(f"Local release asset SHA-256 is invalid: {name}")
        if not isinstance(actual_digest, str) or not digest_pattern.fullmatch(actual_digest):
            raise ValueError(f"Uploaded release asset SHA-256 is missing or malformed: {name}")
        if actual_digest != expected_digest:
            raise ValueError(f"GitHub asset digest mismatch: {name}")


def safe_file(root: Path, relative: str) -> Path:
    candidate = (root / relative).resolve()
    if root.resolve() not in candidate.parents or not candidate.is_file():
        raise ValueError(f"Missing or unsafe corpus path: {relative!r}")
    return candidate


def acceptance_receipt_line(source_run_id: int, source_run_sha: str,
                           parser_manifest_sha256: str,
                           coverage_report_sha256: str) -> str:
    return (
        f"WP-A-ACCEPTED source_run_id={source_run_id} "
        f"source_head_sha={source_run_sha} "
        f"parser_manifest_sha256={parser_manifest_sha256} "
        f"coverage_report_sha256={coverage_report_sha256}"
    )


def acceptance_ack_token(source_run_id: int, source_run_sha: str,
                         parser_manifest_sha256: str,
                         coverage_report_sha256: str) -> str:
    return (
        f"WP-A-ACCEPTED:{source_run_id}:{source_run_sha}:"
        f"{parser_manifest_sha256}:{coverage_report_sha256}"
    )


def verify_acceptance_receipt(issue: dict[str, Any], *, source_run_id: int,
                              source_run_sha: str, parser_manifest_sha256: str,
                              coverage_report_sha256: str,
                              acceptance_ack: str) -> None:
    if not isinstance(source_run_id, int) or source_run_id <= 0:
        raise ValueError("Acceptance receipt source run ID must be a positive integer")
    if not re.fullmatch(r"[0-9a-f]{40}", source_run_sha or ""):
        raise ValueError("Acceptance receipt source head SHA is invalid")
    for name, value in (
        ("parser manifest", parser_manifest_sha256),
        ("coverage report", coverage_report_sha256),
    ):
        if not re.fullmatch(r"[0-9a-f]{64}", value or ""):
            raise ValueError(f"Acceptance receipt {name} SHA-256 is invalid")
    if not isinstance(issue, dict) or issue.get("number") != 148 or issue.get("state") != "closed":
        raise ValueError("Work Package A Issue #148 must be the closed acceptance issue before publication")
    body = issue.get("body")
    if not isinstance(body, str):
        raise ValueError("Work Package A acceptance issue body is missing")
    expected_line = acceptance_receipt_line(
        source_run_id, source_run_sha, parser_manifest_sha256, coverage_report_sha256
    )
    if expected_line not in body.splitlines():
        raise ValueError("Issue #148 lacks the exact acceptance receipt for this source run and report")
    expected_ack = acceptance_ack_token(
        source_run_id, source_run_sha, parser_manifest_sha256, coverage_report_sha256
    )
    if acceptance_ack != expected_ack:
        raise ValueError("Typed acceptance acknowledgement does not match the accepted run/report receipt")


def validate_corpus(root: Path) -> tuple[dict[str, Any], str]:
    root = Path(root)
    manifest_path = safe_file(root, "manifest.json")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    archive = manifest.get("archive", {})
    if archive.get("sha256") != PINNED_SHA256:
        raise ValueError("Pinned source SHA-256 mismatch")
    if archive.get("crc_verified") is not True:
        raise ValueError("ZIP CRC verification is incomplete")
    if archive.get("crc_verified_member_count") != archive.get("member_count"):
        raise ValueError("Not every ZIP member has a CRC receipt")
    if archive.get("ndjson_shard_count") != 20:
        raise ValueError("Expected 20 NDJSON shards")
    members = manifest.get("members", [])
    if len(members) != archive.get("member_count") or any(m.get("crc_verified") is not True for m in members):
        raise ValueError("Per-member CRC receipts are incomplete")
    if sum(bool(m.get("ndjson")) for m in members) != 20:
        raise ValueError("Per-member inventory does not confirm all 20 NDJSON shards")

    totals = manifest.get("totals", {})
    rows = totals.get("valid_rows")
    counts = totals.get("family_counts", {})
    if not isinstance(rows, int) or rows <= 0 or set(counts) != set(FAMILIES):
        raise ValueError("Full-corpus row/family inventory is missing")
    if sum(counts.values()) != rows:
        raise ValueError("Family counts do not sum to total valid rows")
    if counts["misc"] == rows:
        raise ValueError("Rejecting all-misc classification; schema acceptance has failed")
    for family in ("matches", "turns", "logs", "raw"):
        if counts.get(family, 0) <= 0:
            raise ValueError(f"Real-corpus {family} classification is zero")

    stats = manifest.get("families", {})
    if any(stats.get(f, {}).get("rows") != counts[f] for f in FAMILIES):
        raise ValueError("Family manifest row counts disagree")
    if not any(stats.get(f, {}).get("versions") for f in FAMILIES):
        raise ValueError("No observed version/build coverage")
    # Historical timestamp semantics may legitimately remain timezone-naive,
    # numeric-unit-unverified or absent. Publication requires complete
    # observation accounting, not fabricated UTC normalization.
    for family in FAMILIES:
        observations = stats.get(family, {}).get("timestamp_observations")
        if (
            not isinstance(observations, dict)
            or any(type(value) is not int or value < 0 for value in observations.values())
            or sum(observations.values()) != counts[family]
        ):
            raise ValueError(
                f"{family}: timestamp source/type/status observations do not cover every row"
            )

    report_meta = manifest.get("coverage_report", {})
    report = safe_file(root, report_meta.get("path", "coverage_report.md"))
    if sha256_file(report) != report_meta.get("sha256"):
        raise ValueError("Coverage report hash mismatch")
    report_text = report.read_text(encoding="utf-8").lower()
    missing = [marker for marker in REPORT_MARKERS if marker not in report_text]
    if missing:
        raise ValueError("Coverage report is missing required strata/context: " + ", ".join(missing))

    malformed_meta = manifest.get("malformed_rows_file", {})
    malformed = safe_file(root, malformed_meta.get("path", "malformed_rows.jsonl"))
    if sha256_file(malformed) != malformed_meta.get("sha256"):
        raise ValueError("Malformed-row receipt hash mismatch")
    if malformed_meta.get("rows") != totals.get("malformed_rows") or malformed_meta.get("contains_raw_line_content") is not False:
        raise ValueError("Malformed-row receipt is inconsistent or contains raw lines")

    parquet = manifest.get("parquet", {})
    if set(parquet) != set(FAMILIES):
        raise ValueError("Parquet family inventory is incomplete")
    for family in FAMILIES:
        info = parquet[family]
        path = safe_file(root, info["path"])
        if path.stat().st_size != info.get("bytes") or sha256_file(path) != info.get("sha256"):
            raise ValueError(f"{family} Parquet hash/size mismatch")
        if info.get("rows") != counts[family] or info.get("compression") != "ZSTD":
            raise ValueError(f"{family} Parquet rows/compression mismatch")
    return manifest, sha256_file(manifest_path)


def identity_digest(parquet_file: Any) -> tuple[int, str]:
    import pyarrow.parquet as pq
    if parquet_file.metadata.num_rows and "row_sha256" not in parquet_file.schema_arrow.names:
        raise ValueError("Parquet file lacks row_sha256 provenance")
    digest, rows = hashlib.sha256(), 0
    for index in range(parquet_file.metadata.num_row_groups):
        table = parquet_file.read_row_group(index, columns=["row_sha256"])
        for value in table.column("row_sha256").to_pylist():
            if not isinstance(value, str) or len(value) != 64:
                raise ValueError("Invalid row_sha256 provenance value")
            digest.update(value.encode("ascii") + b"\n")
            rows += 1
    return rows, digest.hexdigest()


def partition_parquet(source: Path, output_dir: Path, family: str,
                      max_bytes: int) -> list[dict[str, Any]]:
    import pyarrow.parquet as pq
    source_pf = pq.ParquetFile(source)
    if source_pf.metadata.num_rows == 0:
        return []
    source_rows, source_digest = identity_digest(source_pf)
    if source_rows != source_pf.metadata.num_rows:
        raise ValueError(f"{family}: source row identity count mismatch")
    output_dir.mkdir(parents=True, exist_ok=True)

    groups, current, estimate = [], [], 0
    for index in range(source_pf.metadata.num_row_groups):
        group = source_pf.metadata.row_group(index)
        compressed = sum(group.column(c).total_compressed_size for c in range(group.num_columns))
        if current and estimate + compressed > max_bytes * 0.80:
            groups.append(current)
            current, estimate = [], 0
        current.append(index)
        estimate += compressed
    if current:
        groups.append(current)

    parts, output_digest, total_rows = [], hashlib.sha256(), 0
    for part_index, group_indexes in enumerate(groups):
        filename = f"{family}-part-{part_index:05d}.parquet"
        destination = output_dir / filename
        writer = pq.ParquetWriter(
            destination, source_pf.schema_arrow, compression="zstd",
            compression_level=9, use_dictionary=False, write_statistics=True,
            version="2.6", data_page_version="1.0",
        )
        part_rows = 0
        try:
            for index in group_indexes:
                table = source_pf.read_row_group(index)
                for value in table.column("row_sha256").to_pylist():
                    output_digest.update(value.encode("ascii") + b"\n")
                part_rows += table.num_rows
                writer.write_table(table, row_group_size=max(1, table.num_rows))
        finally:
            writer.close()
        size = destination.stat().st_size
        if size > max_bytes:
            destination.unlink(missing_ok=True)
            raise ValueError(
                f"{filename} exceeds {max_bytes} bytes; rerun the converter with a smaller row-group batch size"
            )
        part_pf = pq.ParquetFile(destination)
        if part_pf.metadata.num_rows != part_rows:
            raise ValueError(f"{filename}: row count changed while splitting")
        for group_index in range(part_pf.metadata.num_row_groups):
            group = part_pf.metadata.row_group(group_index)
            if any(group.column(c).compression != "ZSTD" for c in range(group.num_columns)):
                raise ValueError(f"{filename}: non-ZSTD column found")
        total_rows += part_rows
        parts.append({
            "name": filename, "path": f"parquet/{family}/{filename}",
            "bytes": size, "sha256": sha256_file(destination), "rows": part_rows,
        })
    if total_rows != source_rows or output_digest.hexdigest() != source_digest:
        raise ValueError(f"{family}: row identity/order changed during partitioning")
    return parts


def package_release(source_dir: Path, output_dir: Path, *, release_tag: str,
                    source_run_id: int, source_run_sha: str,
                    acceptance_issue: dict[str, Any], acceptance_ack: str,
                    max_bytes: int = DEFAULT_MAX_BYTES) -> dict[str, Any]:
    import pyarrow.parquet  # noqa: F401
    source_dir, output_dir = Path(source_dir), Path(output_dir)
    if output_dir.exists():
        raise FileExistsError(output_dir)
    if max_bytes < 1024 * 1024 or max_bytes >= 2 * 1024 * 1024 * 1024:
        raise ValueError("max_bytes must be between 1 MiB and GitHub's under-2-GiB asset limit")
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,80}", release_tag):
        raise ValueError("release_tag contains unsupported characters")
    manifest, source_manifest_sha = validate_corpus(source_dir)
    coverage_report = safe_file(source_dir, manifest["coverage_report"]["path"])
    coverage_report_sha = sha256_file(coverage_report)
    verify_acceptance_receipt(
        acceptance_issue, source_run_id=source_run_id, source_run_sha=source_run_sha,
        parser_manifest_sha256=source_manifest_sha,
        coverage_report_sha256=coverage_report_sha,
        acceptance_ack=acceptance_ack,
    )
    output_dir.mkdir(parents=True)
    families, assets = {}, []

    for family in FAMILIES:
        source = safe_file(source_dir, manifest["parquet"][family]["path"])
        parts = partition_parquet(source, output_dir / "parquet" / family, family, max_bytes)
        if sum(p["rows"] for p in parts) != manifest["totals"]["family_counts"][family]:
            raise ValueError(f"{family}: partition rows do not match source counts")
        families[family] = {"rows": manifest["totals"]["family_counts"][family], "parts": parts}
        for part in parts:
            assets.append({"name": part["name"], "path": part["path"], "kind": "parquet_part",
                           "family": family, "bytes": part["bytes"], "sha256": part["sha256"],
                           "rows": part["rows"]})

    # The original parser manifest is copied after the packaging manifest is constructed.
    metadata_files = [
        ("manifest.json", "parser_manifest"),
        (manifest["coverage_report"]["path"], "coverage_report"),
        (manifest["malformed_rows_file"]["path"], "malformed_rows"),
    ]
    for relative, kind in metadata_files:
        source = safe_file(source_dir, relative)
        destination = output_dir / "metadata" / Path(relative).name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
        assets.append({"name": destination.name, "path": f"metadata/{destination.name}",
                       "kind": kind, "bytes": destination.stat().st_size,
                       "sha256": sha256_file(destination)})

    distribution = {
        "schema": "veyra.historical_pvp_distribution_manifest.v1",
        "release_tag": release_tag, "repository": "AEG-1/veyra-model",
        "source_workflow_run_id": source_run_id,
        "source_workflow_head_sha": source_run_sha,
        "source_archive_sha256": manifest["archive"]["sha256"],
        "source_archive_bytes": manifest["archive"]["compressed_bytes"],
        "source_archive_url": "https://github.com/AEG-1/veyra-model/releases/download/dataset/ezyZip.zip",
        "source_manifest_sha256": source_manifest_sha,
        "source_coverage_report_sha256": coverage_report_sha,
        "parser": manifest["parser"], "totals": manifest["totals"],
        "families": families, "asset_max_bytes": max_bytes, "assets": assets,
        "access": "Public GitHub Release assets; no external account required.",
    }
    if len(assets) + 3 > 1000:
        raise ValueError("GitHub Releases allow at most 1,000 assets per release")

    distribution_path = output_dir / "distribution_manifest.json"
    distribution_path.write_text(json.dumps(distribution, indent=2, sort_keys=True) + "\n",
                                 encoding="utf-8")

    lines = [
        "# VEYRA historical PvP dataset",
        "",
        f"- Release: {release_tag}",
        f"- Source archive SHA-256: {manifest['archive']['sha256']}",
        f"- Full-corpus workflow run: {source_run_id}",
        f"- Parser/workflow commit: {source_run_sha or 'not supplied'}",
        f"- Total valid rows: {manifest['totals']['valid_rows']}",
        "- Historical observational data only; not current canonical rules or a complete legal-action inventory.",
        "",
        "| Family | Rows | Parquet parts |",
        "|---|---:|---:|",
    ]
    for family in FAMILIES:
        lines.append(f"| {family} | {families[family]['rows']} | {len(families[family]['parts'])} |")
    lines += [
        "", "Each asset is a complete Parquet file, split only at row-group boundaries.",
        "Install PyArrow, then run:",
        "",
        f"    python scripts/historical_pvp_corpus/download_release.py --tag {release_tag} --output ./veyra-historical-pvp",
        "",
        "Load each family with pyarrow.dataset.dataset(path, format='parquet').",
        "The original ZIP remains the immutable source. No raw corpus rows are copied into Git history.",
        "",
    ]
    (output_dir / "README.md").write_text("\n".join(lines), encoding="utf-8")
    checksum_targets = [distribution_path, output_dir / "README.md"] + [
        output_dir / a["path"] for a in assets
    ]
    (output_dir / "SHA256SUMS").write_text(
        "".join(f"{sha256_file(path)}  {path.relative_to(output_dir).as_posix()}\n"
                for path in sorted(checksum_targets)), encoding="utf-8")
    return distribution


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--release-tag", required=True)
    parser.add_argument("--source-run-id", required=True, type=int)
    parser.add_argument("--source-run-sha", required=True)
    parser.add_argument("--acceptance-issue-json", required=True, type=Path)
    parser.add_argument("--acceptance-ack", required=True)
    parser.add_argument("--max-asset-bytes", type=int, default=DEFAULT_MAX_BYTES)
    args = parser.parse_args()
    issue = json.loads(args.acceptance_issue_json.read_text(encoding="utf-8"))
    result = package_release(
        args.source, args.output, release_tag=args.release_tag,
        source_run_id=args.source_run_id, source_run_sha=args.source_run_sha,
        acceptance_issue=issue, acceptance_ack=args.acceptance_ack,
        max_bytes=args.max_asset_bytes,
    )
    print(json.dumps({
        "release_tag": result["release_tag"], "rows": result["totals"]["valid_rows"],
        "assets": len(result["assets"]),
        "largest_asset_bytes": max((a["bytes"] for a in result["assets"]), default=0),
        "output": str(args.output),
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
