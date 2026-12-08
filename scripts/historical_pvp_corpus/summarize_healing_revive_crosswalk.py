#!/usr/bin/env python3
"""Summarize the pinned sanitized healing/revive formula-path subset."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import zipfile

SOURCE_SHA = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
MANIFEST_SHA = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
REPORT_SHA = "89bf6f90a07aa06960ae8ab90e6f4644fbf7a4ef6098b712967c7108431812f1"
ZIP_SHA = "3cc108229be7820ee59d0f57f4e551586c0316bbcca1a14a723481494bc4ee5f"
ARCHIVE_BYTES = 502_170_934
EXPANDED_BYTES = 9_995_754_059
FAMILY_ROWS = {"logs": 7_016_751, "matches": 29_756, "turns": 492_520, "raw": 42_296, "misc": 7}
RAW_PLAYER_ROWS = 56
RAW_SPECTATOR_ROWS = 42_240

# log rows, raw player parents, raw spectator parents, nested raw occurrences,
# and the exact sanitized standalone-log value-state counts.
PATHS = {
    "actor_cleric_passive_heal": (932_573, 11, 9_371, 96_028, {"number:number_zero": 932_573}),
    "actual_healed": (79_944, 2, 677, 2_817, {"number:number_nonzero": 79_847, "number:number_zero": 97}),
    "heal_amount": (182_480, 6, 1_255, 8_733, {"number:number_nonzero": 182_480}),
    "heal_rate": (82_890, 2, 823, 3_014, {"number:number_nonzero": 82_890}),
    "healed": (30_856, 0, 227, 653, {"number:number_nonzero": 30_743, "number:number_zero": 113}),
    "healing_reduction": (711_029, 8, 5_651, 46_713, {"number:number_nonzero": 711_029}),
    "max_hp_rate": (525_422, 5, 5_996, 33_483, {"number:number_nonzero": 525_422}),
    "raw_heal": (107_854, 2, 723, 3_273, {"number:number_nonzero": 107_854}),
    "recipient_max_hp": (21_870, 0, 1_174, 1_635, {"number:number_nonzero": 21_870}),
    "revive_hp": (4_350, 1, 60, 74, {"number:number_nonzero": 4_350}),
    "revive_rate": (869, 0, 33, 41, {"number:number_nonzero": 869}),
    "source_max_hp": (21_870, 0, 1_174, 1_635, {"number:number_nonzero": 21_870}),
    "target_hp_max": (80_813, 2, 688, 2_858, {"number:number_nonzero": 80_813}),
}


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def object_(value, label):
    if not isinstance(value, dict):
        raise ValueError(f"{label} must be an object")
    return value


def nonnegative_int(value, label):
    if type(value) is not int or value < 0:
        raise ValueError(f"{label} must be a nonnegative integer")
    return value


def build(manifest, zip_sha):
    object_(manifest, "manifest")
    if manifest.get("schema") != "veyra.historical_pvp_corpus_manifest.v1":
        raise ValueError("unexpected manifest schema")
    archive = object_(manifest.get("archive"), "archive")
    parser = object_(manifest.get("parser"), "parser")
    report = object_(manifest.get("coverage_report"), "coverage report")
    totals = object_(manifest.get("totals"), "totals")
    if archive.get("sha256") != SOURCE_SHA or archive.get("compressed_bytes") != ARCHIVE_BYTES:
        raise ValueError("source archive identity mismatch")
    if (archive.get("declared_uncompressed_bytes") != EXPANDED_BYTES
            or archive.get("actual_uncompressed_bytes_read") != EXPANDED_BYTES
            or archive.get("crc_verified") is not True
            or archive.get("crc_verified_member_count") != 20
            or archive.get("member_count") != 20
            or archive.get("ndjson_shard_count") != 20):
        raise ValueError("archive expansion/CRC receipt mismatch")
    if parser.get("version") != "1.0.3" or report.get("sha256") != REPORT_SHA:
        raise ValueError("parser/report pin mismatch")
    if totals.get("family_counts") != FAMILY_ROWS:
        raise ValueError("family denominators do not reconcile")
    if totals.get("valid_rows") != sum(FAMILY_ROWS.values()) or totals.get("malformed_rows") != 0 or totals.get("blank_lines") != 0:
        raise ValueError("source row validation receipt mismatch")
    if not isinstance(zip_sha, str) or len(zip_sha) != 64 or any(c not in "0123456789abcdef" for c in zip_sha.lower()):
        raise ValueError("coverage ZIP digest is invalid")

    families = object_(manifest.get("families"), "families")
    logs = object_(families.get("logs"), "logs")
    raw = object_(families.get("raw"), "raw")
    if logs.get("rows") != FAMILY_ROWS["logs"] or raw.get("rows") != FAMILY_ROWS["raw"]:
        raise ValueError("log/raw family denominators mismatch")
    log_contexts = logs.get("field_path_coverage_by_context")
    raw_contexts = raw.get("field_path_coverage_by_context")
    if not isinstance(log_contexts, list) or len(log_contexts) != 1:
        raise ValueError("unexpected standalone log context partition")
    if not isinstance(raw_contexts, list) or len(raw_contexts) != 2:
        raise ValueError("unexpected raw perspective partition")
    log_context = object_(log_contexts[0], "log context")
    if log_context.get("perspective") != "unknown" or log_context.get("rows") != FAMILY_ROWS["logs"]:
        raise ValueError("standalone log perspective/denominator changed")
    by_perspective = {}
    for context in raw_contexts:
        context = object_(context, "raw context")
        perspective = context.get("perspective")
        if perspective not in ("player", "spectator") or perspective in by_perspective:
            raise ValueError("raw context must partition player/spectator")
        by_perspective[perspective] = context
    if set(by_perspective) != {"player", "spectator"}:
        raise ValueError("missing raw player/spectator context")
    if by_perspective["player"].get("rows") != RAW_PLAYER_ROWS or by_perspective["spectator"].get("rows") != RAW_SPECTATOR_ROWS:
        raise ValueError("raw player/spectator denominators changed")

    log_presence = object_(logs.get("field_path_row_presence"), "log path presence")
    log_absence = object_(logs.get("field_path_absent_rows"), "log path absence")
    log_occurrences = object_(logs.get("field_path_occurrences"), "log occurrences")
    log_states = object_(log_context.get("field_path_value_states"), "log value states")
    raw_presence = object_(raw.get("field_path_row_presence"), "raw path presence")
    raw_occurrences = object_(raw.get("field_path_occurrences"), "raw occurrences")
    player_presence = object_(by_perspective["player"].get("field_path_row_presence"), "player presence")
    spectator_presence = object_(by_perspective["spectator"].get("field_path_row_presence"), "spectator presence")

    rows = []
    for leaf, expected in PATHS.items():
        log_path = "d.details.formula." + leaf
        raw_path = "d.state.new_logs[].details.formula." + leaf
        expected_log, expected_player, expected_spectator, expected_nested, expected_states = expected
        present = nonnegative_int(log_presence.get(log_path, -1), log_path)
        absent = nonnegative_int(log_absence.get(log_path, -1), log_path + " absence")
        occurrences = nonnegative_int(log_occurrences.get(log_path, -1), log_path + " occurrences")
        player = nonnegative_int(player_presence.get(raw_path, -1), raw_path + " player")
        spectator = nonnegative_int(spectator_presence.get(raw_path, -1), raw_path + " spectator")
        raw_parent = nonnegative_int(raw_presence.get(raw_path, -1), raw_path + " raw presence")
        nested = nonnegative_int(raw_occurrences.get(raw_path, -1), raw_path + " nested occurrences")
        states = object_(log_states.get(log_path), log_path + " value states")
        for label, count in states.items():
            nonnegative_int(count, f"{log_path} state {label}")
        if (present, occurrences, player, spectator, nested) != (
            expected_log, expected_log, expected_player, expected_spectator, expected_nested
        ):
            raise ValueError(f"pinned path denominators changed for {leaf}")
        if raw_parent != player + spectator or present + absent != FAMILY_ROWS["logs"]:
            raise ValueError(f"presence/absence denominators do not reconcile for {leaf}")
        if states != expected_states:
            raise ValueError(f"pinned standalone-log value states changed for {leaf}")
        rows.append({
            "leaf": leaf,
            "logRowsPresent": present,
            "logRowsAbsent": absent,
            "logScalarOccurrences": occurrences,
            "logValueStates": dict(sorted(states.items())),
            "rawPlayerSnapshotRowsPresent": player,
            "rawSpectatorSnapshotRowsPresent": spectator,
            "rawSnapshotParentRowsPresent": raw_parent,
            "rawNestedFormulaOccurrences": nested,
        })

    return {
        "schema": "veyra.historical_healing_revive_crosswalk.v1",
        "source": {
            "runId": 47816824681,
            "coverageArtifactId": 16062205698,
            "sourceArchiveSha256": SOURCE_SHA,
            "coverageManifestSha256": MANIFEST_SHA,
            "coverageReportSha256": REPORT_SHA,
            "coverageZipSha256": zip_sha.lower(),
            "parserVersion": parser["version"],
        },
        "denominators": {
            "logs": FAMILY_ROWS["logs"],
            "rawSnapshots": FAMILY_ROWS["raw"],
            "rawPlayerSnapshots": RAW_PLAYER_ROWS,
            "rawSpectatorSnapshots": RAW_SPECTATOR_ROWS,
            "paths": len(rows),
        },
        "paths": rows,
        "claims": {
            "rawValuesEmitted": False,
            "historicalHealFormulaParityProven": False,
            "historicalReviveFormulaParityProven": False,
            "fieldCooccurrenceOrActorJoinProven": False,
            "clericPassiveTriggerProven": False,
            "poisonHealingReductionActiveIncluded": False,
        },
        "interpretation": (
            "Sanitized path, presence, value-state and occurrence evidence only. "
            "Raw snapshot parent rows and nested event occurrences are separate denominators. "
            "Path names do not prove heal input/output identity, source/recipient HP roles, "
            "or correspondence to current native helper parameters. No formula parity or server acceptance."
        ),
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--coverage-archive", type=Path, required=True)
    ap.add_argument("--output", type=Path, required=True)
    args = ap.parse_args()
    archive_bytes = args.coverage_archive.read_bytes()
    zip_sha = sha(archive_bytes)
    if zip_sha != ZIP_SHA:
        raise ValueError("coverage artifact ZIP digest mismatch")
    with zipfile.ZipFile(args.coverage_archive) as archive:
        expected_members = {"manifest.json", "coverage_report.md"}
        if {name for name in archive.namelist() if not name.endswith("/")} != expected_members:
            raise ValueError("coverage ZIP member set mismatch")
        manifest_bytes = archive.read("manifest.json")
        report_bytes = archive.read("coverage_report.md")
    if sha(manifest_bytes) != MANIFEST_SHA or sha(report_bytes) != REPORT_SHA:
        raise ValueError("coverage ZIP member digest mismatch")
    receipt = build(json.loads(manifest_bytes), zip_sha)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Wrote {len(receipt['paths'])} healing/revive path records; no raw source values emitted.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
