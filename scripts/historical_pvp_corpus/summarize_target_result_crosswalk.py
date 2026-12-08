#!/usr/bin/env python3
"""Build a target/result evidence crosswalk from the pinned sanitized coverage ZIP."""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import zipfile

SOURCE_SHA = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
MANIFEST_SHA = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
REPORT_SHA = "89bf6f90a07aa06960ae8ab90e6f4644fbf7a4ef6098b712967c7108431812f1"
ZIP_SHA = "3cc108229be7820ee59d0f57f4e551586c0316bbcca1a14a723481494bc4ee5f"
ARCHIVE_BYTES = 502_170_934
FAMILY_ROWS = {"logs": 7_016_751, "matches": 29_756, "turns": 492_520, "raw": 42_296}
MATCH_COHORTS = {
    ("0.5.2.0", "solo"): 9_102,
    ("0.5.2.0", "team"): 1_089,
    ("0.5.3.0", "solo"): 18_671,
    ("0.5.3.0", "team"): 894,
}
TARGET_PATHS = {
    "matchSkillDescriptorTarget": ("matches", "d.skills[].target", 41, 328),
    "turnSkillDescriptorTarget": ("turns", "d.me.skills[].target", 672, 5_376),
    "rawPlayerSkillDescriptorTarget": ("raw", "d.state.me.skills[].target", 56, 448),
    "derivedLogTarget": ("logs", "d.derived.target", 1_557_675, 1_557_675),
    "derivedLogTargetClass": ("logs", "d.derived.targetCls", 1_557_675, 1_557_675),
    "derivedLogTargetLevel": ("logs", "d.derived.targetLvl", 1_557_675, 1_557_675),
    "derivedLogTargetSide": ("logs", "d.derived.targetSide", 1_557_675, 1_557_675),
}
DAMAGE_PATHS = {
    "matchRosterDamageDealt": ("matches", "d.roster.{redacted_key}.raw.damage_dealt", 29_756, 75_310),
    "rawAllyRosterDamageDealt": ("raw", "d.state.teams.ally.players_by_num.{redacted_key}.damage_dealt", 42_296, 53_305),
    "rawEnemyRosterDamageDealt": ("raw", "d.state.teams.enemy.players_by_num.{redacted_key}.damage_dealt", 42_296, 53_263),
}


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def object_(value, label):
    if not isinstance(value, dict):
        raise ValueError(f"{label} must be an object")
    return value


def count_(value, label):
    if type(value) is not int or value < 0:
        raise ValueError(f"{label} must be a nonnegative integer")
    return value


def contexts_for(family, contexts, expected_count):
    rows = object_(family, "family").get("field_path_coverage_by_context")
    if not isinstance(rows, list) or len(rows) != expected_count:
        raise ValueError("unexpected context partition")
    return [object_(row, "context") for row in rows]


def context_key(context):
    return (context.get("version"), context.get("match_mode"))


def presence(context, path):
    return object_(context.get("field_path_row_presence"), "context presence").get(path, 0)


def absence(context, path):
    rows = count_(context.get("rows"), "context rows")
    absent = object_(context.get("field_path_absent_rows", {}), "context absence").get(path)
    return count_(rows - presence(context, path) if absent is None else absent, "path absence")


def states(context, path):
    value = object_(context.get("field_path_value_states", {}).get(path, {}), "value states")
    for key, value_count in value.items():
        count_(value_count, f"value state {key}")
    return dict(sorted(value.items()))


def combined_states(contexts, path):
    out = Counter()
    for context in contexts:
        out.update(states(context, path))
    return dict(sorted(out.items()))


def path_record(families, path, expected_rows, expected_occurrences):
    family_name, family_path = path
    family = object_(families.get(family_name), family_name)
    rows = count_(family.get("rows"), f"{family_name} rows")
    present = count_(object_(family.get("field_path_row_presence"), "family presence").get(family_path, 0), family_path)
    occurrences = count_(object_(family.get("field_path_occurrences"), "family occurrences").get(family_path, -1), family_path + " occurrences")
    if present != expected_rows or occurrences != expected_occurrences or present > rows:
        raise ValueError(f"pinned row/occurrence counts changed for {family_path}")
    contexts = family.get("field_path_coverage_by_context")
    if not isinstance(contexts, list):
        raise ValueError(f"missing contexts for {family_path}")
    state_counts = combined_states(contexts, family_path)
    return {
        "family": family_name,
        "path": family_path,
        "familyRows": rows,
        "parentRowsWithPath": present,
        "parentRowsWithoutPath": rows - present,
        "nestedOrScalarOccurrences": occurrences,
        "valueStateCounts": state_counts,
    }


def build(manifest, zip_sha):
    object_(manifest, "manifest")
    if manifest.get("schema") != "veyra.historical_pvp_corpus_manifest.v1":
        raise ValueError("unexpected manifest schema")
    archive = object_(manifest.get("archive"), "archive")
    parser = object_(manifest.get("parser"), "parser")
    totals = object_(manifest.get("totals"), "totals")
    report = object_(manifest.get("coverage_report"), "coverage report")
    if archive.get("sha256") != SOURCE_SHA or archive.get("compressed_bytes") != ARCHIVE_BYTES:
        raise ValueError("source archive identity mismatch")
    expanded = archive.get("declared_uncompressed_bytes")
    if (expanded != 9_995_754_059 or archive.get("actual_uncompressed_bytes_read") != expanded
            or archive.get("crc_verified") is not True or archive.get("crc_verified_member_count") != 20
            or archive.get("member_count") != 20 or archive.get("ndjson_shard_count") != 20):
        raise ValueError("archive expansion/CRC receipt mismatch")
    if parser.get("version") != "1.0.3" or report.get("sha256") != REPORT_SHA:
        raise ValueError("parser/report pin mismatch")
    if totals.get("family_counts") != {**FAMILY_ROWS, "misc": 7}:
        raise ValueError("family denominators do not reconcile")
    if totals.get("valid_rows") != sum(FAMILY_ROWS.values()) + 7:
        raise ValueError("valid-row denominator mismatch")
    if totals.get("malformed_rows") != 0 or totals.get("blank_lines") != 0:
        raise ValueError("pinned source has malformed/blank rows")
    if not isinstance(zip_sha, str) or len(zip_sha) != 64 or any(c not in "0123456789abcdef" for c in zip_sha.lower()):
        raise ValueError("coverage ZIP digest is invalid")

    families = object_(manifest.get("families"), "families")
    for name, expected_rows in FAMILY_ROWS.items():
        if object_(families.get(name), name).get("rows") != expected_rows:
            raise ValueError(f"{name} row denominator mismatch")

    # Match-summary result/winner accounting is retained by version and mode.
    matches = object_(families["matches"], "matches")
    mctx = contexts_for(matches, matches.get("field_path_coverage_by_context"), 4)
    by_cohort = {context_key(row): row for row in mctx}
    if set(by_cohort) != set(MATCH_COHORTS):
        raise ValueError("match version/mode cohorts changed")
    match_results = []
    total_result_null = total_winner_absent = 0
    for cohort, expected_rows in MATCH_COHORTS.items():
        context = by_cohort[cohort]
        if context.get("perspective") != "unknown" or context.get("rows") != expected_rows:
            raise ValueError(f"match cohort denominator/perspective mismatch: {cohort}")
        ended_states = states(context, "d.ended")
        result_states = states(context, "d.result")
        winner_states = states(context, "d.winner")
        if presence(context, "d.ended") != expected_rows or presence(context, "d.result") != expected_rows:
            raise ValueError(f"match ended/result path missing in cohort {cohort}")
        winner_absent = absence(context, "d.winner")
        result_null = result_states.get("null:explicit_null", 0)
        result_strings = result_states.get("string:nonempty_string", 0)
        ended_false = ended_states.get("boolean:boolean_false", 0)
        ended_true = ended_states.get("boolean:boolean_true", 0)
        winner_strings = winner_states.get("string:nonempty_string", 0)
        if result_null + result_strings != expected_rows or ended_false + ended_true != expected_rows:
            raise ValueError(f"match result/ended states do not reconcile in {cohort}")
        if winner_strings != presence(context, "d.winner") or winner_absent + winner_strings != expected_rows:
            raise ValueError(f"match winner presence/states do not reconcile in {cohort}")
        if result_null != winner_absent or result_null != ended_false:
            raise ValueError(f"cohort-level result/winner/ended marginals changed in {cohort}")
        total_result_null += result_null
        total_winner_absent += winner_absent
        match_results.append({
            "version": cohort[0], "mode": cohort[1], "perspective": "unknown", "rows": expected_rows,
            "ended": {"false": ended_false, "true": ended_true},
            "result": {"explicitNull": result_null, "nonemptyString": result_strings},
            "winner": {"presentNonemptyString": winner_strings, "absent": winner_absent},
            "contextMarginalsAlign": True, "sameRowRelationshipProven": False,
        })
    if total_result_null != 71 or total_winner_absent != 71:
        raise ValueError("match result/winner aggregate null/absence total changed")

    # Raw snapshots keep player and spectator parent contexts separate.
    raw = object_(families["raw"], "raw")
    rctx = contexts_for(raw, raw.get("field_path_coverage_by_context"), 2)
    raw_by_perspective = {row.get("perspective"): row for row in rctx}
    if set(raw_by_perspective) != {"player", "spectator"}:
        raise ValueError("raw perspective partition changed")
    raw_outcomes = []
    expected_raw = {
        "player": (56, 14, 42),
        "spectator": (42_240, 12_121, 30_119),
    }
    for perspective, (expected_rows, expected_false, expected_true) in expected_raw.items():
        context = raw_by_perspective[perspective]
        if context.get("rows") != expected_rows:
            raise ValueError(f"raw {perspective} denominator changed")
        ended = states(context, "d.state.match.ended")
        winner = states(context, "d.state.match.winner_side")
        season_winner = states(context, "d.state.season_match.winner_side")
        expected_states = {
            "string:empty_string": expected_false,
            "string:nonempty_string": expected_true,
        }
        if presence(context, "d.state.match.ended") != expected_rows:
            raise ValueError("raw match.ended path missing")
        if presence(context, "d.state.match.winner_side") != expected_rows or presence(context, "d.state.season_match.winner_side") != expected_rows:
            raise ValueError("raw winner_side path missing")
        if ended != {"boolean:boolean_false": expected_false, "boolean:boolean_true": expected_true}:
            raise ValueError(f"raw ended state changed for {perspective}")
        if winner != expected_states or season_winner != expected_states:
            raise ValueError(f"raw winner-side state changed for {perspective}")
        raw_outcomes.append({
            "perspective": perspective, "rows": expected_rows,
            "ended": {"false": expected_false, "true": expected_true},
            "matchWinnerSide": {"emptyString": expected_false, "nonemptyString": expected_true},
            "seasonMatchWinnerSide": {"emptyString": expected_false, "nonemptyString": expected_true},
            "contextMarginalsAlign": True, "sameRowRelationshipProven": False,
        })

    target_paths = {}
    for label, spec in TARGET_PATHS.items():
        record = path_record(families, spec[:2], spec[2], spec[3])
        if label == "derivedLogTargetLevel":
            if record["valueStateCounts"] != {"null:explicit_null": spec[2]}:
                raise ValueError("derived target level must remain explicit-null")
        elif record["valueStateCounts"] != {"string:nonempty_string": spec[2]}:
            raise ValueError(f"target descriptor/event value state changed for {label}")
        target_paths[label] = record

    # Preserve version/mode and player/spectator distinctions for aggregate
    # roster damage. These values are output summaries, not event-level results.
    damage_paths = {}
    for label, spec in DAMAGE_PATHS.items():
        record = path_record(families, spec[:2], spec[2], spec[3])
        damage_paths[label] = record

    return {
        "schema": "veyra.historical_target_result_crosswalk.v1",
        "source": {
            "runId": 47816824681, "coverageArtifactId": 16062205698,
            "sourceArchiveSha256": SOURCE_SHA, "coverageManifestSha256": MANIFEST_SHA,
            "coverageReportSha256": REPORT_SHA, "coverageZipSha256": zip_sha.lower(),
            "parserVersion": parser["version"],
        },
        "denominators": {
            "matchSummaries": FAMILY_ROWS["matches"], "rawSnapshots": FAMILY_ROWS["raw"],
            "combatLogs": FAMILY_ROWS["logs"], "turnSnapshots": FAMILY_ROWS["turns"],
            "rawPlayerSnapshots": 56, "rawSpectatorSnapshots": 42_240,
        },
        "matchResultByVersionAndMode": match_results,
        "rawWinnerStateByPerspective": raw_outcomes,
        "targetPaths": target_paths,
        "aggregateDamagePaths": damage_paths,
        "claims": {
            "rawValuesEmitted": False, "resultWinnerSameRowJoinProven": False,
            "historicalTargetTypeTranslationProven": False,
            "historicalDamageToEventAttributionProven": False,
            "historicalTerminalLegalityProven": False,
        },
        "interpretation": (
            "Sanitized path/presence/type/occurrence evidence only. Cohort marginal equality is not a row join. "
            "Target strings, result strings, winner values, actor identities and private values are not emitted. "
            "No historical legality, terminal encoding, event attribution or current-client parity is established."
        ),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--coverage-archive", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    archive_bytes = args.coverage_archive.read_bytes()
    zip_sha = digest(archive_bytes)
    if zip_sha != ZIP_SHA:
        raise ValueError("coverage artifact ZIP digest mismatch")
    with zipfile.ZipFile(args.coverage_archive) as archive:
        expected_members = {"manifest.json", "coverage_report.md"}
        if {name for name in archive.namelist() if not name.endswith("/")} != expected_members:
            raise ValueError("coverage ZIP member set mismatch")
        manifest_bytes = archive.read("manifest.json")
        report_bytes = archive.read("coverage_report.md")
    if digest(manifest_bytes) != MANIFEST_SHA or digest(report_bytes) != REPORT_SHA:
        raise ValueError("coverage ZIP member digest mismatch")
    result = build(json.loads(manifest_bytes), zip_sha)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print("Wrote target/result crosswalk; no raw values emitted.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
