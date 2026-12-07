#!/usr/bin/env python3
"""Independent structural audit of the pinned historical PvP archive.

Every non-directory ZIP member is read to EOF for CRC verification. A deterministic
reservoir sample from each NDJSON shard is parsed and summarized. Only field names,
JSON types, counts and known-safe family labels are emitted; source values and rows
are never written to the report.
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import random
import re
import sys
import zipfile
from pathlib import Path
from typing import Any, Iterable

EXPECTED_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
EXPECTED_COMPRESSED_BYTES = 502_170_934
EXPECTED_EXPANDED_BYTES = 9_995_754_059
EXPECTED_SHARDS = 20
DEFAULT_SAMPLES_PER_SHARD = 64
MAX_PATH_DEPTH = 7
MAX_NODES_PER_ROW = 4096
TOP_LIMIT = 30
TYPE_FIELDS = ("record_family", "family", "record_type", "recordType", "type")
SAFE_ALIASES = {
    "header": "misc", "archive_header": "misc",
    "match": "matches", "matches": "matches", "match_summary": "matches",
    "turn": "turns", "turn_snapshot": "turns", "turn_state": "turns",
    "log": "logs", "combat_log": "logs", "battle_log": "logs",
    "raw": "raw", "raw_state": "raw", "state_snapshot": "raw",
    "misc": "misc", "ancillary": "misc",
}
SENSITIVE_KEY_PARTS = (
    "account", "user_id", "player_id", "email", "token", "csrf", "cookie",
    "session", "password", "secret", "authorization", "target_key",
    "inventory", "loadout", "skills",
)
TIMESTAMP_HINT = re.compile(r"(?:time|date|timestamp|epoch|created|updated|started|ended)", re.I)
VERSION_HINT = re.compile(r"(?:version|build|revision|release)", re.I)
SAFE_KEY = re.compile(r"^[A-Za-z][A-Za-z0-9_.-]{0,79}$")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def safe_component(value: Any) -> str:
    key = str(value)
    if key in {"<private-field>", "<other-field>"}:
        return key
    if any(part in key.lower() for part in SENSITIVE_KEY_PARTS):
        return "<private-field>"
    return key if SAFE_KEY.fullmatch(key) else "<other-field>"


def safe_path(path: str) -> str:
    if path == "$":
        return "$"
    return ".".join(
        safe_component(part) if part not in {"[]", "$"} else part
        for part in path.split(".")
    )


def json_type(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, dict):
        return "object"
    if isinstance(value, list):
        return "array"
    if isinstance(value, str):
        return "string"
    if isinstance(value, int):
        return "integer"
    if isinstance(value, float):
        return "number"
    return "other"


def normalize_label(value: str) -> str:
    return value.strip().lower().replace("-", "_").replace(" ", "_")


def reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate object key")
        result[key] = value
    return result


def classify_object_shape(record: dict[str, Any]) -> str | None:
    """Mirror converter checks, without storing any discriminator values."""
    for field in TYPE_FIELDS:
        value = record.get(field)
        if isinstance(value, str) and normalize_label(value) in SAFE_ALIASES:
            return "explicit:" + field
    keys = set(record)
    if {"viewer", "match", "teams", "me"}.issubset(keys):
        return "shape:viewer_match_teams_me"
    if "details" in keys and keys.intersection({"id", "log_id", "timestamp", "datetime", "created_at"}):
        return "shape:details_with_log_identity"
    nested_turn = record.get("turn") if isinstance(record.get("turn"), dict) else {}
    if ("turn_no" in keys and keys.intersection({"actor", "turn", "state", "user_id", "side"})) or (
        "turn" in keys and any(k in nested_turn for k in ("turn_no", "user_id", "side", "actor"))
    ):
        return "shape:turn_snapshot"
    if ({"match_id", "season_match", "match"} & keys) and keys.intersection(
        {"players", "result", "winner", "started_at", "ended_at"}
    ):
        return "shape:match_summary"
    if isinstance(record.get("header"), dict):
        return "shape:header_object"
    return None


def new_stats() -> dict[str, collections.Counter]:
    names = (
        "root_types", "root_keys", "root_shapes", "path_presence", "path_types",
        "discriminator_paths", "recognized_discriminator_labels", "timestamp_paths",
        "version_paths", "object_rule_hits", "sample_json_errors",
    )
    return {name: collections.Counter() for name in names}


def walk_structure(value: Any, path: str, depth: int, budget: list[int], stats: dict[str, collections.Counter]) -> None:
    if depth > MAX_PATH_DEPTH or budget[0] <= 0:
        return
    budget[0] -= 1
    kind = json_type(value)
    normalized_path = safe_path(path)
    stats["path_presence"][normalized_path] += 1
    stats["path_types"][(normalized_path, kind)] += 1
    if isinstance(value, dict):
        rule = classify_object_shape(value)
        if rule:
            stats["object_rule_hits"][(normalized_path, rule)] += 1
        for field in TYPE_FIELDS:
            if field not in value:
                continue
            candidate = value[field]
            field_path = safe_path(f"{path}.{field}")
            stats["discriminator_paths"][(field_path, json_type(candidate))] += 1
            if isinstance(candidate, str):
                label = normalize_label(candidate)
                if label in SAFE_ALIASES:
                    stats["recognized_discriminator_labels"][(field_path, label, SAFE_ALIASES[label])] += 1
        for key, child in value.items():
            component = safe_component(key)
            child_path = f"{path}.{component}"
            lowered = str(key).lower()
            if TIMESTAMP_HINT.search(lowered):
                stats["timestamp_paths"][(safe_path(child_path), json_type(child))] += 1
            if VERSION_HINT.search(lowered):
                stats["version_paths"][(safe_path(child_path), json_type(child))] += 1
            walk_structure(child, child_path, depth + 1, budget, stats)
    elif isinstance(value, list):
        for child in value[:100]:
            walk_structure(child, path + ".[]", depth + 1, budget, stats)


def inspect_sample(samples: list[tuple[int, bytes]]) -> dict[str, collections.Counter]:
    stats = new_stats()
    for _line_number, raw in samples:
        try:
            row = json.loads(raw.decode("utf-8", errors="strict"), object_pairs_hook=reject_duplicate_keys)
        except UnicodeDecodeError:
            stats["sample_json_errors"]["invalid_utf8"] += 1
            continue
        except (json.JSONDecodeError, ValueError):
            stats["sample_json_errors"]["invalid_json_or_duplicate_key"] += 1
            continue
        stats["root_types"][json_type(row)] += 1
        if isinstance(row, dict):
            keys = sorted(safe_component(key) for key in row)
            stats["root_shapes"][json.dumps(keys, ensure_ascii=True, separators=(",", ":"))] += 1
            for key in row:
                stats["root_keys"][safe_component(key)] += 1
        walk_structure(row, "$", 0, [MAX_NODES_PER_ROW], stats)
    return stats


def reservoir_sample(stream: Iterable[bytes], limit: int, seed: int) -> tuple[list[tuple[int, bytes]], int, int, int]:
    rng = random.Random(seed)
    selected: list[tuple[int, bytes]] = []
    line_count = blank_count = byte_count = seen = 0
    for line_number, raw_line in enumerate(stream, 1):
        line_count += 1
        byte_count += len(raw_line)
        raw = raw_line.rstrip(b"\r\n")
        if not raw.strip():
            blank_count += 1
            continue
        seen += 1
        if len(selected) < limit:
            selected.append((line_number, raw))
        else:
            candidate = rng.randrange(seen)
            if candidate < limit:
                selected[candidate] = (line_number, raw)
    selected.sort(key=lambda pair: pair[0])
    return selected, line_count, blank_count, byte_count


def serialize_stats(stats: dict[str, collections.Counter]) -> dict[str, list[dict[str, Any]]]:
    rendered = {}
    for name, counter in stats.items():
        rendered[name] = [
            {"key": list(key) if isinstance(key, tuple) else key, "count": count}
            for key, count in counter.most_common(TOP_LIMIT)
        ]
    return rendered


def merge_stats(target: dict[str, collections.Counter], source: dict[str, collections.Counter]) -> None:
    for name in target:
        target[name].update(source[name])


def render_markdown(report: dict[str, Any]) -> str:
    audit = report["audit"]
    lines = [
        "# Independent historical PvP schema audit",
        "",
        f"Archive SHA-256: {audit['archive_sha256']}",
        f"Compressed bytes: {audit['compressed_bytes']}",
        f"Expanded bytes read: {audit['actual_expanded_bytes_read']}",
        f"ZIP members read to EOF (CRC checked): {audit['zip_members_read_to_eof']}",
        f"NDJSON shards: {audit['ndjson_shards']}",
        f"Lines including blanks: {audit['total_lines_including_blank']}",
        f"Blank lines: {audit['blank_lines']}",
        f"Deterministic samples: {audit['actual_samples']} (limit {audit['samples_per_shard_limit']} per shard)",
        f"Sample JSON errors: {audit['sampled_line_parse_errors']}",
        "",
        "This report contains structural field names and counts only. It does not include source row values, line contents, account identifiers, tokens or private field values.",
        "",
        "## Per-shard structural sample",
        "",
        "| Member | Lines | Blank | Samples | Root shapes (top 4) |",
        "|---|---:|---:|---:|---|",
    ]
    for member in report["per_member"]:
        if not member["ndjson"]:
            continue
        shape_items = member["structure"]["root_shapes"][:4]
        shapes = "; ".join(
            f"{item['key']} x {item['count']}" for item in shape_items
        ) or "No object roots in sample"
        lines.append(
            f"| {member['member']} | {member['nonblank_lines']:,} | {member['blank_lines']:,} | "
            f"{member['sample_count']} | {shapes} |"
        )
    combined = report["combined_sample_structure"]
    for title, key in (
        ("Top-level key presence", "root_keys"),
        ("Top-level object shapes", "root_shapes"),
        ("Nested structural paths", "path_presence"),
        ("Candidate record discriminators", "discriminator_paths"),
        ("Recognized safe discriminator labels", "recognized_discriminator_labels"),
        ("Timestamp-like paths", "timestamp_paths"),
        ("Version/build-like paths", "version_paths"),
        ("Objects matching existing converter shape rules", "object_rule_hits"),
    ):
        lines.extend(["", f"## {title}", "", "| Path or signature | Sample count |", "|---|---:|"])
        values = combined[key]
        if not values:
            lines.append("| none observed in sample | 0 |")
        for item in values:
            rendered_key = json.dumps(item["key"], ensure_ascii=True)
            lines.append(f"| {rendered_key} | {item['count']} |")
    lines.extend([
        "",
        "## Interpretation boundary",
        "",
        "The counts describe only the deterministic structural sample. They are not population family counts, legal-action evidence, current mechanics, or a substitute for rerunning the full converter after classification rules are repaired.",
        "",
    ])
    return "\n".join(lines)


def audit_archive(archive_path: Path, output_dir: Path, *, samples_per_shard: int = DEFAULT_SAMPLES_PER_SHARD) -> dict[str, Any]:
    if output_dir.exists():
        raise FileExistsError("Output directory already exists")
    if samples_per_shard < 1:
        raise ValueError("samples_per_shard must be positive")
    archive_bytes = archive_path.stat().st_size
    archive_hash = sha256_file(archive_path)
    if archive_bytes != EXPECTED_COMPRESSED_BYTES:
        raise ValueError("Archive size mismatch")
    if archive_hash != EXPECTED_SHA256:
        raise ValueError("Archive SHA-256 mismatch")

    output_dir.mkdir(parents=True)
    combined = new_stats()
    member_reports = []
    total_expanded = total_lines = total_blank = total_samples = total_crc = 0
    with zipfile.ZipFile(archive_path, "r") as archive:
        infos = sorted((item for item in archive.infolist() if not item.is_dir()), key=lambda item: item.filename)
        duplicates = [name for name, count in collections.Counter(item.filename for item in infos).items() if count > 1]
        if duplicates:
            raise ValueError("Duplicate ZIP member filenames")
        shards = [item for item in infos if item.filename.lower().endswith((".ndjson", ".jsonl"))]
        if len(shards) != EXPECTED_SHARDS:
            raise ValueError("Unexpected NDJSON shard count")
        declared_expanded = sum(item.file_size for item in infos)
        if declared_expanded != EXPECTED_EXPANDED_BYTES:
            raise ValueError("Expanded-size mismatch")

        for info in infos:
            is_shard = info.filename.lower().endswith((".ndjson", ".jsonl"))
            member_bytes = line_count = blank_count = 0
            samples: list[tuple[int, bytes]] = []
            if is_shard:
                seed = int.from_bytes(hashlib.sha256(info.filename.encode("utf-8")).digest()[:8], "big")
                with archive.open(info, "r") as stream:
                    samples, line_count, blank_count, member_bytes = reservoir_sample(stream, samples_per_shard, seed)
            else:
                with archive.open(info, "r") as stream:
                    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                        member_bytes += len(chunk)
            # Reading each member to EOF causes zipfile to validate its CRC.
            total_crc += 1
            total_expanded += member_bytes
            total_lines += line_count
            total_blank += blank_count
            total_samples += len(samples)
            sample_stats = inspect_sample(samples) if is_shard else new_stats()
            merge_stats(combined, sample_stats)
            member_reports.append({
                "member": safe_component(Path(info.filename).name),
                "ndjson": is_shard,
                "declared_uncompressed_bytes": info.file_size,
                "bytes_read_to_eof": member_bytes,
                "crc_checked_by_read_to_eof": True,
                "line_count_including_blank": line_count,
                "blank_lines": blank_count,
                "nonblank_lines": line_count - blank_count,
                "sample_count": len(samples),
                "sample_json_errors": serialize_stats({"sample_json_errors": sample_stats["sample_json_errors"]})["sample_json_errors"],
                "structure": serialize_stats(sample_stats),
            })

    if total_expanded != EXPECTED_EXPANDED_BYTES:
        raise ValueError("Actual expanded bytes read mismatch")
    if total_crc != len(infos):
        raise ValueError("Not all ZIP members were read to EOF")
    sample_errors = sum(
        item["count"] for member in member_reports for item in member["sample_json_errors"]
    )
    report = {
        "audit": {
            "archive_sha256": archive_hash,
            "compressed_bytes": archive_bytes,
            "declared_expanded_bytes": declared_expanded,
            "actual_expanded_bytes_read": total_expanded,
            "zip_members_read_to_eof": total_crc,
            "ndjson_shards": len(shards),
            "sampling_method": "deterministic per-shard reservoir sample",
            "samples_per_shard_limit": samples_per_shard,
            "actual_samples": total_samples,
            "sampled_line_parse_errors": sample_errors,
            "total_lines_including_blank": total_lines,
            "blank_lines": total_blank,
            "note": "Structural sample only. No source row values or identifiers are emitted.",
        },
        "per_member": member_reports,
        "combined_sample_structure": serialize_stats(combined),
    }
    (output_dir / "schema-audit.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    (output_dir / "schema-audit.md").write_text(render_markdown(report), encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--samples-per-shard", type=int, default=DEFAULT_SAMPLES_PER_SHARD)
    args = parser.parse_args()
    report = audit_archive(args.archive, args.output, samples_per_shard=args.samples_per_shard)
    audit = report["audit"]
    print(json.dumps({
        "archive_sha256": audit["archive_sha256"],
        "zip_members_read_to_eof": audit["zip_members_read_to_eof"],
        "ndjson_shards": audit["ndjson_shards"],
        "actual_samples": audit["actual_samples"],
        "total_lines_including_blank": audit["total_lines_including_blank"],
        "blank_lines": audit["blank_lines"],
        "output": str(args.output),
    }, indent=2))
    print("Report generated")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"schema audit failed: {type(error).__name__}", file=sys.stderr)
        raise
