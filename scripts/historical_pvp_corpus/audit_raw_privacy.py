#!/usr/bin/env python3
"""Read-only privacy scan of the existing WP-A Parquet payload.

Only aggregate counts and sanitized schema paths are emitted. Raw source values
are never logged, returned or written to the review receipt.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import ipaddress
import json
import re
import sys
from pathlib import Path
from typing import Any

PINNED_ARCHIVE_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
PINNED_MANIFEST_SHA256 = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
FAMILIES = ("logs", "matches", "turns", "raw", "misc")
RAW_VALUE_COLUMNS = (
    "original_json", "event_timestamp_raw", "event_timestamp_raw_json",
    "version_raw", "version_value_json",
)

DYNAMIC_KEY_RE = re.compile(
    r"^(?:\d{6,}|[0-9a-fA-F-]{24,}|"
    r"(?:user|account|player|enemy|ally|attacker|defender)[:_-].+|"
    r"(?:match|turn|team|room|session)[:_-](?:\d{3,}|[0-9a-fA-F-]{12,}))$",
    re.IGNORECASE,
)
CREDENTIAL_KEY_RE = re.compile(
    r"^(?:password|passwd|pwd|secret|authorization|auth|cookie|csrf|"
    r"access[_-]?token|refresh[_-]?token|api[_-]?key|credential|bearer|token)$",
    re.IGNORECASE,
)
PERSONAL_KEY_RE = re.compile(
    r"^(?:email|e_mail|phone|telephone|ip|ip_address|address|postal_code|"
    r"real_name|full_name|display_name)$",
    re.IGNORECASE,
)
IDENTIFIER_KEY_RE = re.compile(
    r"^(?:username|user_name|user_id|userid|account_id|accountid|"
    r"player_id|playerid|character_id|characterid|match_id|matchid|"
    r"session_id|sessionid|my_key|mykey|uuid|device_id|deviceid|"
    r"client_id|clientid)$",
    re.IGNORECASE,
)
EMAIL_RE = re.compile(r"(?i)\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b")
URL_RE = re.compile(r"(?i)\b(?:https?://|www\.)[^\s\"'<>]+")
JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
BEARER_RE = re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/-]{12,}={0,2}")
SECRET_ASSIGNMENT_RE = re.compile(
    r"(?i)\b(?:password|passwd|secret|access[_-]?token|refresh[_-]?token|api[_-]?key|csrf)\s*[:=]\s*[^\s,;]{6,}"
)
IPV4_CANDIDATE_RE = re.compile(r"(?<![0-9.])(?:\d{1,3}\.){3}\d{1,3}(?![0-9.])")


class PrivacyAuditError(ValueError):
    """Raised when the existing corpus cannot be completely and safely scanned."""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


DYNAMIC_MAP_PARENTS = frozenset({"roster", "cls", "comps", "matchup", "skill", "live", "vs"})


def dynamic_map_key(parent_path: str) -> bool:
    parent = parent_path.rsplit(".", 1)[-1].casefold() if parent_path else ""
    return parent in DYNAMIC_MAP_PARENTS


def safe_component(key: Any, parent_path: str = "") -> str:
    text = str(key)
    if dynamic_map_key(parent_path) or DYNAMIC_KEY_RE.fullmatch(text):
        return "{redacted_key}"
    if len(text) >= 48 and re.fullmatch(r"[A-Za-z0-9_-]+", text):
        return "{redacted_key}"
    return text[:96]


def key_category(key: str, path: str) -> str | None:
    normalized = key.strip().replace("-", "_").casefold()
    if CREDENTIAL_KEY_RE.fullmatch(normalized):
        return "credential_like_field"
    if PERSONAL_KEY_RE.fullmatch(normalized):
        return "personal_data_field"
    if IDENTIFIER_KEY_RE.fullmatch(normalized):
        return "identifier_field"
    if normalized in {"matchid", "sessionid", "mykey"}:
        return "match_or_session_identifier"
    if normalized in {"username", "user", "opp", "opponent"}:
        return "participant_label_or_identifier"
    if normalized == "name" and ("roster" in path.casefold() or "player" in path.casefold()):
        return "participant_label_or_identifier"
    if normalized == "key" and ("roster" in path.casefold() or "player" in path.casefold()):
        return "participant_identifier"
    if normalized in {"src", "url"}:
        return "source_or_url_reference"
    return None


def add_pattern_counts(value: str, family: str, counts: Counter) -> None:
    if EMAIL_RE.search(value):
        counts[(family, "email_address_pattern")] += 1
    if JWT_RE.search(value):
        counts[(family, "jwt_like_pattern")] += 1
    if BEARER_RE.search(value):
        counts[(family, "bearer_credential_pattern")] += 1
    if SECRET_ASSIGNMENT_RE.search(value):
        counts[(family, "secret_assignment_pattern")] += 1
    if URL_RE.search(value):
        counts[(family, "url_pattern")] += 1
    for candidate in IPV4_CANDIDATE_RE.findall(value):
        try:
            ipaddress.ip_address(candidate)
        except ValueError:
            continue
        counts[(family, "ipv4_address_pattern")] += 1


def audit_value_tree(
    value: Any,
    *,
    family: str,
    path: str,
    key_counts: Counter,
    pattern_counts: Counter,
) -> None:
    if isinstance(value, dict):
        for raw_key, child in value.items():
            is_dynamic_key = dynamic_map_key(path) or bool(DYNAMIC_KEY_RE.fullmatch(str(raw_key)))
            component = safe_component(raw_key, path)
            child_path = f"{path}.{component}" if path else component
            category = key_category(str(raw_key), child_path)
            if category:
                key_counts[(family, child_path, category)] += 1
            if is_dynamic_key:
                key_counts[(
                    family,
                    f"{path}.{{redacted_key}}" if path else "{redacted_key}",
                    "dynamic_identifier_key",
                )] += 1
            audit_value_tree(
                child, family=family, path=child_path,
                key_counts=key_counts, pattern_counts=pattern_counts,
            )
        return
    if isinstance(value, list):
        for child in value:
            audit_value_tree(
                child, family=family, path=f"{path}[]",
                key_counts=key_counts, pattern_counts=pattern_counts,
            )
        return
    if isinstance(value, str):
        add_pattern_counts(value, family, pattern_counts)


def audit_raw_privacy(
    artifact_dir: Path,
    *,
    expected_manifest_sha256: str | None = PINNED_MANIFEST_SHA256,
    source_run_id: int = 47816824681,
    source_head_sha: str = "b517c73391f62faa79464558abb8dbaeb3dc956a",
) -> dict[str, Any]:
    artifact_dir = Path(artifact_dir)
    manifest_path = artifact_dir / "manifest.json"
    if not manifest_path.is_file():
        raise PrivacyAuditError("Full-corpus artifact is missing manifest.json")
    manifest_sha256 = sha256_file(manifest_path)
    if expected_manifest_sha256 and manifest_sha256 != expected_manifest_sha256:
        raise PrivacyAuditError("Manifest SHA-256 differs from the pinned report receipt")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise PrivacyAuditError("manifest.json is not valid UTF-8 JSON") from error
    archive = manifest.get("archive", {})
    if archive.get("sha256") != PINNED_ARCHIVE_SHA256:
        raise PrivacyAuditError("Artifact does not reference the pinned source archive")
    parquet_meta = manifest.get("parquet", {})
    totals = manifest.get("totals", {})
    family_totals = totals.get("family_counts", {})
    if set(parquet_meta) != set(FAMILIES) or set(family_totals) != set(FAMILIES):
        raise PrivacyAuditError("Family Parquet or row-count inventory is incomplete")

    import pyarrow.parquet as pq

    key_counts: Counter = Counter()
    pattern_counts: Counter = Counter()
    family_rows: dict[str, int] = {}
    raw_column_rows: dict[str, dict[str, int]] = {}
    total_rows = 0

    for family in FAMILIES:
        info = parquet_meta[family]
        path_name = info.get("path")
        if not isinstance(path_name, str) or Path(path_name).name != path_name:
            raise PrivacyAuditError(f"{family}: unsafe Parquet path")
        parquet_path = artifact_dir / path_name
        if not parquet_path.is_file():
            raise PrivacyAuditError(f"{family}: Parquet file is missing")
        if parquet_path.stat().st_size != info.get("bytes") or sha256_file(parquet_path) != info.get("sha256"):
            raise PrivacyAuditError(f"{family}: Parquet size/SHA-256 mismatch")
        parquet_file = pq.ParquetFile(parquet_path)
        expected_rows = family_totals[family]
        if parquet_file.metadata.num_rows != expected_rows or info.get("rows") != expected_rows:
            raise PrivacyAuditError(f"{family}: Parquet rows do not match manifest")
        columns = set(parquet_file.schema_arrow.names)
        if "original_json" not in columns:
            raise PrivacyAuditError(f"{family}: original_json column is missing")
        selected = ["original_json"] + [
            name for name in RAW_VALUE_COLUMNS[1:] if name in columns
        ]
        column_nonempty = {name: 0 for name in selected}
        row_count = 0

        for batch in parquet_file.iter_batches(batch_size=16384, columns=selected):
            arrays = {
                name: batch.column(batch.schema.get_field_index(name)).to_pylist()
                for name in selected
            }
            for row_index, original_json in enumerate(arrays["original_json"]):
                row_count += 1
                if not isinstance(original_json, str):
                    raise PrivacyAuditError(f"{family}: original_json is not a string")
                try:
                    record = json.loads(original_json)
                except json.JSONDecodeError as error:
                    raise PrivacyAuditError(
                        f"{family}: malformed original_json during privacy scan"
                    ) from error
                audit_value_tree(
                    record, family=family, path="",
                    key_counts=key_counts, pattern_counts=pattern_counts,
                )
                for column_name, values in arrays.items():
                    value = values[row_index]
                    if value is not None and value != "":
                        column_nonempty[column_name] += 1
                    if isinstance(value, str) and column_name != "original_json":
                        add_pattern_counts(value, family, pattern_counts)

        if row_count != expected_rows:
            raise PrivacyAuditError(f"{family}: not every Parquet row was privacy-scanned")
        family_rows[family] = row_count
        raw_column_rows[family] = column_nonempty
        total_rows += row_count

    if total_rows != totals.get("valid_rows"):
        raise PrivacyAuditError("Privacy scan row total does not match corpus total")

    safe_key_findings = [
        {"family": family, "path": path, "category": category, "occurrences": count}
        for (family, path, category), count in sorted(
            key_counts.items(), key=lambda item: (item[0][0], item[0][1], item[0][2])
        )
    ]
    safe_pattern_findings = [
        {"family": family, "pattern": pattern, "occurrences": count}
        for (family, pattern), count in sorted(pattern_counts.items())
    ]

    credential_hits = sum(
        item["occurrences"] for item in safe_key_findings
        if item["category"] == "credential_like_field"
    ) + sum(
        item["occurrences"] for item in safe_pattern_findings
        if item["pattern"] in {"jwt_like_pattern", "bearer_credential_pattern", "secret_assignment_pattern"}
    )
    personal_hits = sum(
        item["occurrences"] for item in safe_key_findings
        if item["category"] == "personal_data_field"
    ) + sum(
        item["occurrences"] for item in safe_pattern_findings
        if item["pattern"] in {"email_address_pattern", "ipv4_address_pattern"}
    )
    identifier_hits = sum(
        item["occurrences"] for item in safe_key_findings
        if item["category"] in {
            "identifier_field", "match_or_session_identifier",
            "participant_label_or_identifier", "participant_identifier", "dynamic_identifier_key",
        }
    )

    if credential_hits:
        status = "BLOCKED_CREDENTIAL_LIKE_FIELDS_OR_VALUES_PRESENT"
    elif personal_hits:
        status = "BLOCKED_PERSONAL_DATA_FIELDS_OR_VALUES_PRESENT"
    elif identifier_hits:
        status = "REVIEW_REQUIRED_IDENTIFIER_OR_PARTICIPANT_FIELDS_PRESENT"
    else:
        status = "NO_KNOWN_HIGH_RISK_PATTERN_DETECTED_HUMAN_REVIEW_REQUIRED"

    return {
        "schema": "veyra.historical_pvp_parquet_privacy_review.v1",
        "status": status,
        "source_run_id": source_run_id,
        "source_head_sha": source_head_sha,
        "source_archive_sha256": archive["sha256"],
        "parser_manifest_sha256": manifest_sha256,
        "rows_scanned": total_rows,
        "family_rows": family_rows,
        "raw_columns_scanned": selected_column_union(RAW_VALUE_COLUMNS, raw_column_rows),
        "raw_column_nonempty_rows_by_family": raw_column_rows,
        "field_key_findings": safe_key_findings[:500],
        "value_pattern_findings": safe_pattern_findings,
        "credential_like_occurrences": credential_hits,
        "personal_data_like_occurrences": personal_hits,
        "identifier_or_participant_occurrences": identifier_hits,
        "raw_values_emitted": False,
        "limitations": [
            "Heuristic privacy screening is not a proof of anonymity.",
            "Only sanitized field paths and aggregate counts are emitted; raw source values are never emitted.",
            "Participant labels and opaque identifiers require human distribution review.",
            "This audit does not alter, redact, classify or rewrite Parquet rows.",
        ],
        "public_release_decision": "NOT_AUTHORIZED_BY_AUTOMATED_SCAN",
    }


def selected_column_union(candidates: tuple[str, ...], by_family: dict[str, dict[str, int]]) -> list[str]:
    selected = set()
    for columns in by_family.values():
        selected.update(columns)
    return [name for name in candidates if name in selected]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--source-run-id", type=int, default=47816824681)
    parser.add_argument("--source-head-sha", default="b517c73391f62faa79464558abb8dbaeb3dc956a")
    parser.add_argument("--expected-manifest-sha256", default=PINNED_MANIFEST_SHA256)
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.source_head_sha):
        parser.error("--source-head-sha must be a lowercase 40-character commit SHA")
    try:
        result = audit_raw_privacy(
            args.artifact_dir,
            expected_manifest_sha256=args.expected_manifest_sha256,
            source_run_id=args.source_run_id,
            source_head_sha=args.source_head_sha,
        )
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(
            json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8"
        )
    except (PrivacyAuditError, OSError) as error:
        print(f"Privacy audit failed: {error}", file=sys.stderr)
        return 1
    print(
        f"Scanned {result['rows_scanned']} Parquet rows; "
        f"credential-like={result['credential_like_occurrences']}, "
        f"personal-data-like={result['personal_data_like_occurrences']}, "
        f"identifier/participant={result['identifier_or_participant_occurrences']}. "
        "No raw values emitted."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
