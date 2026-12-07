#!/usr/bin/env python3
"""Read-only, sanitized review of the pinned historical PvP source ZIP.

No Parquet conversion is performed. The exact pinned converter is imported only
for classification and safe semantic labels. Receipts contain aggregates only.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import importlib.util
import json
from pathlib import Path
import zipfile
from typing import Any

EXPECTED_ARCHIVE_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3be0053"
EXPECTED_COMPRESSED_BYTES = 502_170_934
EXPECTED_EXPANDED_BYTES = 9_995_754_059
EXPECTED_SHARDS = 20
EXPECTED_MEMBERS = 20
SOURCE_RUN_ID = 47816824681
SOURCE_HEAD_SHA = "b517c73391f62faa79464558abb8dbaeb3dc956a"
SOURCE_MANIFEST_SHA256 = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
SOURCE_REPORT_SHA256 = "89bf6f90a07aa06960ae8ab90e6f4644fbf7a4ef6098b712967c7108431812f1"
EXPECTED_CONVERTER_BLOB_SHA1 = "338467e3cd14eaef8fefacd35f9db1d6dc59adeb"
EXPECTED_SKILL_BOOK_BLOB_SHA1 = "14ea5f9118cb7c1d26f1aed4e7ab6818e91c4cc9"
EXPECTED_CONVERTER_GIT_BLOB_SHA1 = "338467e3cd14eaef8fefacd35f9db1d6dc59adeb"
EXPECTED_PRIVACY_AUDITOR_GIT_BLOB_SHA1 = "0d9e08990f245beed4ab6bfc4985823e13fdcccb"
EXPECTED_SKILL_BOOK_GIT_BLOB_SHA1 = "14ea5f9118cb7c1d26f1aed4e7ab6818e91c4cc9"
FAMILIES = ("logs", "matches", "turns", "raw", "misc")
EXPECTED_FAMILY_ROWS = {
    "logs": 7_016_751, "matches": 29_756, "turns": 492_520,
    "raw": 42_296, "misc": 7,
}

SKILL_PATHS = (
    "d.details.skill", "d.derived.skill",
    "d.details.source_skill", "d.derived.source_skill",
    "d.me.skills", "d.state.me.skills",
    "d.skill", "d.state.skill", "d.skills", "d.state.skills",
    "d.players[].skills", "d.state.players[].skills",
    "d.teams.ally.players_by_num{}.skills",
    "d.teams.enemy.players_by_num{}.skills",
    "d.state.teams.ally.players_by_num{}.skills",
    "d.state.teams.enemy.players_by_num{}.skills",
    "d.roster{}.skills", "d.state.roster{}.skills",
    "d.new_logs[].details.skill", "d.new_logs[].details.skills",
    "d.state.new_logs[].details.skill", "d.state.new_logs[].details.skills",
    "d.state.new_logs[].skill",
    "d.details.skills", "d.derived.skills",
)
SKILL_NAME_FIELDS = ("name", "skillName", "skill_name")
SKILL_ID_FIELDS = ("id", "skillId", "skill_id")
SKILL_COST_FIELDS = ("cost", "resCost", "res_cost", "resourceCost", "resource_cost")
SKILL_FULL_FIELDS = ("full",)
SKILL_TARGET_FIELDS = ("target",)
SKILL_MULTIPLIER_FIELDS = ("mult", "skillMult", "skill_mult", "multiplier")
ROLE_FLAG_PATHS = (
    "d.me.can_act", "d.state.me.can_act", "d.viewer.can_act", "d.state.viewer.can_act",
    "d.me.can_toggle_auto", "d.state.me.can_toggle_auto",
    "d.viewer.can_toggle_auto", "d.state.viewer.can_toggle_auto",
    "d.me.is_party_leader", "d.state.me.is_party_leader",
    "d.viewer.is_party_leader", "d.state.viewer.is_party_leader",
)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def git_blob_sha1(path: Path) -> str:
    """Return Git's content-addressed blob SHA-1 for an exact file."""
    data = Path(path).read_bytes()
    header = f"blob {len(data)}\0".encode("ascii")
    return hashlib.sha1(header + data).hexdigest()


def require_pinned_git_blob(path: Path, expected_sha1: str, label: str) -> str:
    actual_sha1 = git_blob_sha1(path)
    if actual_sha1 != expected_sha1:
        raise ValueError(f"{label} does not match its pinned Git blob identity")
    return actual_sha1



def git_blob_sha1(path: Path) -> str:
    payload = Path(path).read_bytes()
    header = f"blob {len(payload)}\\0".encode("ascii")
    return hashlib.sha1(header + payload).hexdigest()


def load_module(path: Path, module_name: str):
    spec = importlib.util.spec_from_file_location(module_name, Path(path))
    if spec is None or spec.loader is None:
        raise ValueError("Pinned review dependency could not be loaded")
    import sys
    module = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = module
    spec.loader.exec_module(module)
    return module


def values_at_path(record: Any, path: str) -> tuple[bool, list[Any]]:
    """Resolve dotted paths, expanding only explicit [] arrays or {} map values.

    Dictionary keys are never returned or serialized; {} is used for maps such
    as players_by_num whose keys may themselves be participant identifiers.
    """
    nodes = [record]
    for segment in path.split("."):
        expand_array = segment.endswith("[]")
        expand_map_values = segment.endswith("{}")
        key = segment[:-2] if (expand_array or expand_map_values) else segment
        next_nodes: list[Any] = []
        for node in nodes:
            if not isinstance(node, dict) or key not in node:
                continue
            value = node[key]
            if expand_array and isinstance(value, list):
                next_nodes.extend(value)
            elif expand_map_values and isinstance(value, dict):
                next_nodes.extend(value.values())
            else:
                next_nodes.append(value)
        nodes = next_nodes
        if not nodes:
            return False, []
    return True, nodes


def value_category(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean_true" if value else "boolean_false"
    if isinstance(value, (int, float)):
        if value == 0:
            return "number_zero"
        return "number_positive" if value > 0 else "number_negative"
    if isinstance(value, str):
        return "empty_string" if not value.strip() else "nonempty_string"
    if isinstance(value, list):
        return "empty_array" if not value else "nonempty_array"
    if isinstance(value, dict):
        return "empty_object" if not value else "nonempty_object"
    return "unknown"


def first_present(mapping: dict[str, Any], fields: tuple[str, ...]):
    for field in fields:
        if field in mapping:
            return True, mapping[field]
    return False, None


def new_skill_stats() -> dict[str, Any]:
    return {
        "rowsWithPath": 0,
        "containerValues": 0,
        "containerTypes": Counter(),
        "emptyArrays": 0,
        "nonemptyArrays": 0,
        "arrayEntries": 0,
        "descriptorCount": 0,
        "descriptorObjects": 0,
        "scalarEntries": 0,
        "otherEntries": 0,
        "nameFieldPresent": 0,
        "knownNameOccurrences": 0,
        "unrecognizedNameOccurrences": 0,
        "knownNames": set(),
        "unrecognizedNames": set(),
        "idFieldPresent": 0,
        "idCategories": Counter(),
        "costFieldPresent": 0,
        "costCategories": Counter(),
        "fullFieldPresent": 0,
        "fullCategories": Counter(),
        "targetFieldPresent": 0,
        "targetTypes": Counter(),
        "multiplierFieldPresent": 0,
        "multiplierCategories": Counter(),
    }


def record_skill_descriptor(
    entry: Any,
    stats: dict[str, Any],
    known_names: set[str],
    converter: Any,
) -> None:
    stats["descriptorCount"] += 1
    if isinstance(entry, dict):
        stats["descriptorObjects"] += 1
        present, name = first_present(entry, SKILL_NAME_FIELDS)
        if present:
            stats["nameFieldPresent"] += 1
            if isinstance(name, str) and name.strip():
                normalized = name.strip().casefold()
                if normalized in known_names:
                    stats["knownNameOccurrences"] += 1
                    stats["knownNames"].add(normalized)
                else:
                    stats["unrecognizedNameOccurrences"] += 1
                    stats["unrecognizedNames"].add(normalized)

        present, identifier = first_present(entry, SKILL_ID_FIELDS)
        if present:
            stats["idFieldPresent"] += 1
            stats["idCategories"][value_category(identifier)] += 1

        present, cost = first_present(entry, SKILL_COST_FIELDS)
        if present:
            stats["costFieldPresent"] += 1
            stats["costCategories"][value_category(cost)] += 1

        present, full = first_present(entry, SKILL_FULL_FIELDS)
        if present:
            stats["fullFieldPresent"] += 1
            stats["fullCategories"][value_category(full)] += 1

        present, target = first_present(entry, SKILL_TARGET_FIELDS)
        if present:
            stats["targetFieldPresent"] += 1
            stats["targetTypes"][converter.json_value_type(target)] += 1

        present, multiplier = first_present(entry, SKILL_MULTIPLIER_FIELDS)
        if present:
            stats["multiplierFieldPresent"] += 1
            stats["multiplierCategories"][value_category(multiplier)] += 1
    elif isinstance(entry, str):
        stats["scalarEntries"] += 1
        normalized = entry.strip().casefold()
        if normalized:
            if normalized in known_names:
                stats["knownNameOccurrences"] += 1
                stats["knownNames"].add(normalized)
            else:
                stats["unrecognizedNameOccurrences"] += 1
                stats["unrecognizedNames"].add(normalized)
    else:
        stats["otherEntries"] += 1


def record_skill_container(
    containers: list[Any],
    stats: dict[str, Any],
    known_names: set[str],
    converter: Any,
) -> None:
    stats["containerValues"] += len(containers)
    for value in containers:
        stats["containerTypes"][converter.json_value_type(value)] += 1
        if isinstance(value, list):
            if value:
                stats["nonemptyArrays"] += 1
            else:
                stats["emptyArrays"] += 1
            stats["arrayEntries"] += len(value)
            for entry in value:
                record_skill_descriptor(entry, stats, known_names, converter)
        elif isinstance(value, (dict, str)):
            record_skill_descriptor(value, stats, known_names, converter)


def merge_skill_stats(per_family: dict[str, dict[str, Any]]) -> dict[str, Any]:
    merged = new_skill_stats()
    for stats in per_family.values():
        for key, value in stats.items():
            if isinstance(value, Counter):
                merged[key].update(value)
            elif isinstance(value, set):
                merged[key].update(value)
            else:
                merged[key] += value
    return merged


def serialize_skill_stats(stats: dict[str, Any]) -> dict[str, Any]:
    output: dict[str, Any] = {}
    for key, value in stats.items():
        if isinstance(value, Counter):
            output[key] = dict(sorted(value.items()))
        elif isinstance(value, set):
            output["uniqueKnownNames" if key == "knownNames" else "uniqueUnrecognizedNames"] = len(value)
        else:
            output[key] = value
    return output


def new_path_group(paths: tuple[str, ...]) -> dict[str, Any]:
    group = {
        path: {
            family: {
                "rowsWithPath": 0,
                "valuesObserved": 0,
                "valueTypes": Counter(),
                "timestampStates": Counter(),
            }
            for family in FAMILIES
        }
        for path in paths
    }
    group["_rowsWithAnyCandidate"] = Counter()
    return group


def increment_path_observations(
    record: Any,
    family: str,
    paths: tuple[str, ...],
    group: dict[str, Any],
    converter: Any,
    *,
    classify_timestamp: bool = False,
) -> None:
    row_has_any = False
    for path in paths:
        present, values = values_at_path(record, path)
        if not present:
            continue
        row_has_any = True
        stats = group[path][family]
        stats["rowsWithPath"] += 1
        stats["valuesObserved"] += len(values)
        for value in values:
            stats["valueTypes"][converter.json_value_type(value)] += 1
            if classify_timestamp:
                _, label = converter.timestamp(value, present=True)
                stats["timestampStates"][str(label)] += 1
    if row_has_any:
        group["_rowsWithAnyCandidate"][family] += 1


def serialize_path_group(group: dict[str, Any]) -> dict[str, Any]:
    paths = {}
    for path, by_family in sorted(group.items()):
        if path.startswith("_"):
            continue
        paths[path] = {
            family: {
                "rowsWithPath": by_family[family]["rowsWithPath"],
                "valuesObserved": by_family[family]["valuesObserved"],
                "valueTypes": dict(sorted(by_family[family]["valueTypes"].items())),
                "timestampStates": dict(sorted(by_family[family]["timestampStates"].items())),
            }
            for family in FAMILIES
        }
    return {
        "paths": paths,
        "rowsWithAnyCandidate": {
            family: group["_rowsWithAnyCandidate"][family]
            for family in FAMILIES
        },
    }


def safe_context_label(value: Any) -> str:
    return value if isinstance(value, str) else "unknown"


def review_archive(
    archive_path: Path,
    output_path: Path,
    converter: Any,
    privacy: Any,
    skill_book: dict[str, Any],
) -> dict[str, Any]:
    archive_path = Path(archive_path)
    actual_size = archive_path.stat().st_size
    actual_sha256 = sha256_file(archive_path)
    if actual_size != EXPECTED_COMPRESSED_BYTES or actual_sha256 != EXPECTED_ARCHIVE_SHA256:
        raise ValueError("Pinned source archive identity mismatch")

    skill_map = skill_book.get("skills", {})
    kit_map = skill_book.get("kits", {})
    if not isinstance(skill_map, dict) or not isinstance(kit_map, dict):
        raise ValueError("Pinned skill reference structure invalid")
    known_names = {str(name).strip().casefold() for name in skill_map}

    family_rows: Counter = Counter()
    kind_rows: Counter = Counter()
    method_rows: Counter = Counter()
    contexts: Counter = Counter()
    timestamp_stats = new_path_group(tuple(converter.TIMESTAMP_COVERAGE_PATHS))
    cursor_stats = new_path_group(tuple(converter.CURSOR_PATHS))
    source_stats = new_path_group(tuple(converter.SOURCE_PATHS))
    role_flag_stats = {
        path: {family: Counter() for family in FAMILIES}
        for path in ROLE_FLAG_PATHS
    }
    skill_stats = {
        path: {family: new_skill_stats() for family in FAMILIES}
        for path in SKILL_PATHS
    }
    field_key_counts: Counter = Counter()
    pattern_counts: Counter = Counter()

    total_bytes = 0
    total_lines = 0
    valid_rows = 0
    blank_lines = 0
    malformed_rows = 0
    crc_verified_members = 0
    ndjson_members = 0
    member_names: set[str] = set()

    with zipfile.ZipFile(archive_path, "r") as archive:
        infos = [info for info in archive.infolist() if not info.is_dir()]
        for info in infos:
            if info.filename in member_names:
                raise ValueError("Duplicate source ZIP member name")
            member_names.add(info.filename)
        if len(infos) != EXPECTED_MEMBERS:
            raise ValueError("Pinned source ZIP member count mismatch")

        for info in infos:
            if info.filename.lower().endswith(".ndjson"):
                ndjson_members += 1
                with archive.open(info, "r") as stream:
                    for raw_line in stream:
                        total_bytes += len(raw_line)
                        total_lines += 1
                        if not raw_line.strip():
                            blank_lines += 1
                            continue
                        try:
                            record = converter.parse_json_strict(raw_line.decode("utf-8"))
                        except (UnicodeDecodeError, ValueError):
                            malformed_rows += 1
                            continue

                        family, kind, method = converter.classify(record)
                        if family not in FAMILIES:
                            family = "misc"
                        family_rows[family] += 1
                        kind_rows[(family, kind)] += 1
                        method_rows[(family, method)] += 1
                        valid_rows += 1

                        perspective = safe_context_label(converter.perspective_bucket(record))
                        version = safe_context_label(
                            converter.context_value_label(record, converter.VERSION_PATHS)
                        )
                        mode = safe_context_label(
                            converter.context_value_label(record, converter.MATCH_MODE_PATHS)
                        )
                        contexts[(family, perspective, version, mode)] += 1

                        increment_path_observations(
                            record, family, tuple(converter.TIMESTAMP_COVERAGE_PATHS),
                            timestamp_stats, converter, classify_timestamp=True,
                        )
                        increment_path_observations(
                            record, family, tuple(converter.CURSOR_PATHS),
                            cursor_stats, converter,
                        )
                        increment_path_observations(
                            record, family, tuple(converter.SOURCE_PATHS),
                            source_stats, converter,
                        )

                        for path in ROLE_FLAG_PATHS:
                            present, value = converter.get_path_observation(record, path)
                            if present:
                                role_flag_stats[path][family][value_category(value)] += 1

                        for path in SKILL_PATHS:
                            present, containers = values_at_path(record, path)
                            if present:
                                stats = skill_stats[path][family]
                                stats["rowsWithPath"] += 1
                                record_skill_container(containers, stats, known_names, converter)

                        privacy.audit_value_tree(
                            record,
                            family=family,
                            path="",
                            key_counts=field_key_counts,
                            pattern_counts=pattern_counts,
                        )
                    # Iteration reaches EOF; ZipExtFile validates the member CRC.
                crc_verified_members += 1
            else:
                with archive.open(info, "r") as stream:
                    while True:
                        chunk = stream.read(8 * 1024 * 1024)
                        if not chunk:
                            break
                        total_bytes += len(chunk)
                crc_verified_members += 1

    family_counts = {family: family_rows[family] for family in FAMILIES}
    validation = {
        "archiveSha256MatchesPin": actual_sha256 == EXPECTED_ARCHIVE_SHA256,
        "compressedBytesMatchPin": actual_size == EXPECTED_COMPRESSED_BYTES,
        "expandedBytesMatchPin": total_bytes == EXPECTED_EXPANDED_BYTES,
        "memberCountMatchesPin": len(member_names) == EXPECTED_MEMBERS,
        "memberNamesUnique": len(member_names) == EXPECTED_MEMBERS,
        "allMemberCrcsVerified": crc_verified_members == EXPECTED_MEMBERS,
        "ndjsonShardCountMatchesPin": ndjson_members == EXPECTED_SHARDS,
        "validRowsMatchPin": valid_rows == sum(EXPECTED_FAMILY_ROWS.values()),
        "blankLinesMatchPin": blank_lines == 0,
        "malformedRowsMatchPin": malformed_rows == 0,
        "familyCountsMatchPin": family_counts == EXPECTED_FAMILY_ROWS,
    }
    all_valid = all(validation.values())

    skill_overall = {
        path: serialize_skill_stats(merge_skill_stats(skill_stats[path]))
        for path in SKILL_PATHS
    }
    skill_by_family = {
        path: {
            family: serialize_skill_stats(skill_stats[path][family])
            for family in FAMILIES
        }
        for path in SKILL_PATHS
    }

    key_categories = Counter()
    sanitized_paths = Counter()
    for (family, field_path, category), count in field_key_counts.items():
        key_categories[(family, category)] += count
        sanitized_paths[(family, field_path, category)] += count
    pattern_output: dict[str, dict[str, int]] = {}
    for (family, pattern), count in sorted(pattern_counts.items()):
        pattern_output.setdefault(family, {})[pattern] = count
    top_field_paths = [
        {"family": family, "path": field_path, "category": category, "occurrences": count}
        for (family, field_path, category), count in sanitized_paths.most_common(40)
    ]
    context_rows = [
        {"family": family, "perspective": perspective, "version": version, "mode": mode, "rows": count}
        for (family, perspective, version, mode), count in sorted(contexts.items())
    ]

    receipt = {
        "schema": "veyra.historical_pvp_source_content_review.v1",
        "reviewKind": "read_only_source_archive_content_aggregation",
        "source": {
            "repository": "AEG-1/veyra-model",
            "sourceWorkflowRunId": SOURCE_RUN_ID,
            "sourceWorkflowHeadSha": SOURCE_HEAD_SHA,
            "sourceArchiveSha256": actual_sha256,
            "sourceArchiveBytes": actual_size,
            "parserVersion": getattr(converter, "PARSER_VERSION", "unknown"),
            "parserCommit": SOURCE_HEAD_SHA,
            "converterGitBlobSha1": EXPECTED_CONVERTER_GIT_BLOB_SHA1,
            "privacyAuditorGitBlobSha1": EXPECTED_PRIVACY_AUDITOR_GIT_BLOB_SHA1,
            "skillBookGitBlobSha1": EXPECTED_SKILL_BOOK_GIT_BLOB_SHA1,
            "coverageManifestSha256": SOURCE_MANIFEST_SHA256,
            "coverageReportSha256": SOURCE_REPORT_SHA256,
            "skillBookDefinitionCount": len(skill_map),
            "skillBookKitReferenceCount": len(kit_map),
            "skillBookSourceKind": "pinned_model_reference_not_live_client_authority",
        },
        "archive": {
            "compressedBytes": actual_size,
            "expandedBytesRead": total_bytes,
            "members": len(member_names),
            "ndjsonShards": ndjson_members,
            "crcVerifiedMembers": crc_verified_members,
            "totalLines": total_lines,
            "validRows": valid_rows,
            "blankLines": blank_lines,
            "malformedRows": malformed_rows,
        },
        "familyCounts": family_counts,
        "familyKindCounts": {
            family: dict(sorted(
                (kind, count)
                for (bucket_family, kind), count in kind_rows.items()
                if bucket_family == family
            ))
            for family in FAMILIES
        },
        "classificationMethodCounts": {
            family: dict(sorted(
                (method, count)
                for (bucket_family, method), count in method_rows.items()
                if bucket_family == family
            ))
            for family in FAMILIES
        },
        "context": {
            "familyPerspectiveCounts": {
                family: {
                    label: sum(count for (bucket, perspective, _, _), count in contexts.items()
                               if bucket == family and perspective == label)
                    for label in ("player", "spectator", "unknown")
                }
                for family in FAMILIES
            },
            "familyVersionModeRows": context_rows,
            "roleFlags": {
                path: {
                    family: dict(sorted(role_flag_stats[path][family].items()))
                    for family in FAMILIES
                }
                for path in ROLE_FLAG_PATHS
            },
        },
        "skills": {
            "reference": {
                "definitionCount": len(skill_map),
                "kitReferenceCount": len(kit_map),
                "comparisonIsNameOnly": True,
                "rawSkillNamesEmitted": False,
                "rawSkillIdsEmitted": False,
            },
            "bySourcePath": skill_overall,
            "bySourcePathAndFamily": skill_by_family,
        },
        "fieldPathCoverage": {
            "timestamps": serialize_path_group(timestamp_stats),
            "cursors": serialize_path_group(cursor_stats),
            "sources": serialize_path_group(source_stats),
        },
        "privacy": {
            "valuePatternOccurrencesByFamily": pattern_output,
            "fieldKeyCategoriesByFamily": {
                family: dict(sorted(
                    (category, count)
                    for (bucket, category), count in key_categories.items()
                    if bucket == family
                ))
                for family in FAMILIES
            },
            "topSanitizedFieldPaths": top_field_paths,
            "rawValuesEmitted": False,
        },
        "validation": validation,
        "acceptance": {
            "sourceArchiveStructureAndCountsReconciled": all_valid,
            "isPhase2Acceptance": False,
            "isPublicationAuthorization": False,
            "limitations": [
                "This is a read-only source-ZIP aggregation; it does not rerun conversion.",
                "All Parquet rows were separately checked by lineage verifier #47826188036; this receipt reconciles source family/context/schema counts only.",
                "Skill-book matching compares observed name strings to the pinned 43-definition model reference; it does not prove full live-client catalogue coverage.",
                "Perspective remains unknown where same-record evidence is absent.",
                "Timezone-naive and numeric timestamp semantics remain unverified; no UTC range or epoch unit is inferred.",
                "Cursor/source observations are path-presence candidates, not protocol-semantic proof.",
                "Pattern and field-key counts are heuristic occurrences, not unique people/values or proof of anonymity.",
            ],
        },
    }

    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return receipt


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--converter", type=Path, required=True)
    parser.add_argument("--privacy-auditor", type=Path, required=True)
    parser.add_argument("--skill-book", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    require_pinned_git_blob(
        args.converter, EXPECTED_CONVERTER_GIT_BLOB_SHA1, "Converter"
    )
    require_pinned_git_blob(
        args.privacy_auditor, EXPECTED_PRIVACY_AUDITOR_GIT_BLOB_SHA1, "Privacy auditor"
    )
    require_pinned_git_blob(
        args.skill_book, EXPECTED_SKILL_BOOK_GIT_BLOB_SHA1, "Skill-book reference"
    )
    if git_blob_sha1(args.converter) != EXPECTED_CONVERTER_BLOB_SHA1:
        raise ValueError("Pinned converter source identity mismatch")
    if git_blob_sha1(args.skill_book) != EXPECTED_SKILL_BOOK_BLOB_SHA1:
        raise ValueError("Pinned skill-book source identity mismatch")
    converter = load_module(args.converter, "veyra_pinned_converter")
    privacy = load_module(args.privacy_auditor, "veyra_pinned_privacy_auditor")
    skill_book = json.loads(args.skill_book.read_text(encoding="utf-8"))
    receipt = review_archive(
        args.archive, args.output, converter, privacy, skill_book
    )
    print(
        "Read-only source review completed: "
        f"{receipt['archive']['validRows']} rows across "
        f"{receipt['archive']['ndjsonShards']} pinned shards; "
        "sanitized aggregate receipt written."
    )
    return 0 if receipt["acceptance"]["sourceArchiveStructureAndCountsReconciled"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
