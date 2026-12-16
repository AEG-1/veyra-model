#!/usr/bin/env python3
"""Inventory formula-path presence from the pinned sanitized coverage ZIP only."""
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
EXPANDED_BYTES = 9_995_754_059
FAMILY_ROWS = {"logs": 7_016_751, "matches": 29_756, "turns": 492_520, "raw": 42_296, "misc": 7}
LOG_PREFIX = "d.details.formula."
RAW_PREFIX = "d.state.new_logs[].details.formula."
SPECIAL = {"attack_notes[]", "defense_notes[]", "{redacted_key}"}
# Stable names used by the focused synthetic contract tests.
LOG_FORMULA_PREFIX = LOG_PREFIX
RAW_FORMULA_PREFIX = RAW_PREFIX
SPECIAL_FORMULA_LEAVES = SPECIAL
EXPECTED_FAMILY_ROWS = FAMILY_ROWS
EXPECTED_SOURCE_ARCHIVE_SHA256 = SOURCE_SHA
EXPECTED_SOURCE_ARCHIVE_BYTES = ARCHIVE_BYTES
EXPECTED_SOURCE_ARCHIVE_EXPANDED_BYTES = EXPANDED_BYTES
EXPECTED_COVERAGE_MANIFEST_SHA256 = MANIFEST_SHA
EXPECTED_COVERAGE_REPORT_SHA256 = REPORT_SHA
EXPECTED_PARSER_VERSION = "1.0.3"
GROUPS = (
    ("healing_revival", ("heal", "healed", "healing", "revive", "cleric_passive"), ("src/core/effects.js",)),
    ("shield_mitigation", ("shield", "blocked", "ignore_shield", "damage_taken", "healing_reduction"), ("src/core/effects.js", "src/core/shield_ledger.js")),
    ("effect_lifecycle", ("effect", "effects", "poison", "bleed", "burn", "stun", "frostfire", "duration", "turns_left", "ready_owner_turn", "cooldown", "stack", "curse", "proc"), ("src/core/effects.js", "src/core/native_turn_preparation.js", "src/core/turn_scheduler.js")),
    ("skill_resource_proc", ("skill", "resource", "token", "cost", "free_token"), ("src/core/skill_rules.js", "src/core/advanced_resource.js", "src/core/engine.js")),
    ("attack_defense_exchange", ("attack", "defense", "armor_penetration", "exchange", "retaliation", "retal", "score", "pet"), ("src/core/combat_math.js", "src/core/engine.js")),
    ("damage_staging", ("damage", "dealt", "pre", "after", "before", "outgoing", "multiplier", "counter", "main_hit", "flat_bonus", "base"), ("src/core/combat_math.js", "src/core/effects.js", "src/core/engine.js")),
    ("turn_target_state", ("turn", "target", "recipient", "slot"), ("src/core/native_turn_preparation.js", "src/core/turn_scheduler.js", "src/core/roster_slots.js")),
)

def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

def object_(value, label):
    if not isinstance(value, dict):
        raise ValueError(f"{label} must be an object")
    return value

def value_states(contexts, path):
    counts = Counter()
    for context in contexts:
        states = object_(context.get("field_path_value_states", {}).get(path, {}), "value states")
        for label, count in states.items():
            if type(count) is not int or count < 0:
                raise ValueError("value-state counts must be nonnegative integers")
            counts[label] += count
    return dict(sorted(counts.items()))

def classify(leaf):
    parts, padded = leaf.casefold().split("_"), "_" + leaf.casefold() + "_"
    for name, tokens, modules in GROUPS:
        if any((f"_{token}_" in padded if "_" in token else token in parts) for token in tokens):
            return name, list(modules)
    return "unmapped_other", []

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
    if (archive.get("declared_uncompressed_bytes") != EXPANDED_BYTES or archive.get("actual_uncompressed_bytes_read") != EXPANDED_BYTES
            or archive.get("crc_verified") is not True or archive.get("crc_verified_member_count") != 20
            or archive.get("member_count") != 20 or archive.get("ndjson_shard_count") != 20):
        raise ValueError("archive expansion/CRC receipt mismatch")
    if parser.get("version") != "1.0.3" or report.get("sha256") != REPORT_SHA:
        raise ValueError("parser/report pin mismatch")
    if totals.get("family_counts") != FAMILY_ROWS or totals.get("valid_rows") != sum(FAMILY_ROWS.values()):
        raise ValueError("family denominators do not reconcile")
    if totals.get("malformed_rows") != 0 or totals.get("blank_lines") != 0:
        raise ValueError("pinned source has malformed/blank rows")
    if not isinstance(zip_sha, str) or len(zip_sha) != 64 or any(c not in "0123456789abcdef" for c in zip_sha.lower()):
        raise ValueError("coverage ZIP digest is invalid")
    families = object_(manifest.get("families"), "families")
    logs, raw = object_(families.get("logs"), "logs"), object_(families.get("raw"), "raw")
    if logs.get("rows") != FAMILY_ROWS["logs"] or raw.get("rows") != FAMILY_ROWS["raw"]:
        raise ValueError("logs/raw row denominators mismatch")
    lctx = logs.get("field_path_coverage_by_context")
    rctx = raw.get("field_path_coverage_by_context")
    if not isinstance(lctx, list) or len(lctx) != 1 or not isinstance(rctx, list) or len(rctx) != 2:
        raise ValueError("unexpected path context partition")
    lc = object_(lctx[0], "log context")
    lp = object_(lc.get("field_path_row_presence"), "log presence")
    la = object_(lc.get("field_path_absent_rows"), "log absence")
    lo = object_(logs.get("field_path_occurrences"), "log occurrences")
    rp = object_(raw.get("field_path_row_presence"), "raw presence")
    ro = object_(raw.get("field_path_occurrences"), "raw occurrences")
    by_perspective = {}
    for ctx in rctx:
        ctx = object_(ctx, "raw context")
        perspective = ctx.get("perspective")
        if perspective not in ("player", "spectator") or perspective in by_perspective:
            raise ValueError("raw context must distinguish player/spectator")
        by_perspective[perspective] = ctx
    if set(by_perspective) != {"player", "spectator"}:
        raise ValueError("missing raw perspective context")
    players, spectators = by_perspective["player"], by_perspective["spectator"]
    pr, sr = players.get("rows"), spectators.get("rows")
    if (pr, sr) != (56, 42_240):
        raise ValueError("player/spectator row counts mismatch")
    pp = object_(players.get("field_path_row_presence"), "player presence")
    sp = object_(spectators.get("field_path_row_presence"), "spectator presence")
    pa = object_(players.get("field_path_absent_rows"), "player absence")
    sa = object_(spectators.get("field_path_absent_rows"), "spectator absence")
    log_paths = {k[len(LOG_PREFIX):] for k in lp if k.startswith(LOG_PREFIX)}
    raw_paths = {k[len(RAW_PREFIX):] for k in rp if k.startswith(RAW_PREFIX)}
    leaves = log_paths - SPECIAL
    if len(leaves) != 192 or leaves != raw_paths - SPECIAL or log_paths - leaves != SPECIAL or raw_paths - leaves != SPECIAL:
        raise ValueError("named 192-path inventory or special markers do not reconcile")
    rows, group_counts = [], Counter()
    for leaf in sorted(leaves):
        lpath, rpath = LOG_PREFIX + leaf, RAW_PREFIX + leaf
        if lpath not in lo or rpath not in ro:
            raise ValueError(f"missing separate occurrence count for {leaf}")
        lpresent, lmissing, locc = lp.get(lpath, 0), la.get(lpath, 0), lo[lpath]
        ppresent, spresent = pp.get(rpath, 0), sp.get(rpath, 0)
        pmissing, smissing = pa.get(rpath, pr - ppresent), sa.get(rpath, sr - spresent)
        rpresent, rocc = rp.get(rpath, 0), ro[rpath]
        counts = (lpresent, lmissing, locc, ppresent, spresent, pmissing, smissing, rpresent, rocc)
        if any(type(n) is not int or n < 0 for n in counts):
            raise ValueError(f"invalid count for {leaf}")
        if lpresent + lmissing != FAMILY_ROWS["logs"] or ppresent + pmissing != pr or spresent + smissing != sr:
            raise ValueError(f"presence/absence denominator mismatch for {leaf}")
        if rpresent != ppresent + spresent or rocc < rpresent:
            raise ValueError(f"raw snapshot/event counts do not reconcile for {leaf}")
        group, modules = classify(leaf)
        group_counts[group] += 1
        rows.append({"leaf": leaf, "logRowsPresent": lpresent, "logRowsAbsent": lmissing,
            "logValueOccurrences": locc, "rawPlayerSnapshotRowsPresent": ppresent,
            "rawPlayerSnapshotRowsAbsent": pmissing, "rawSpectatorSnapshotRowsPresent": spresent,
            "rawSpectatorSnapshotRowsAbsent": smissing, "rawSnapshotRowsPresent": rpresent,
            "rawNestedLogOccurrences": rocc, "logValueStates": value_states(lctx, lpath),
            "rawNestedValueStates": value_states(rctx, rpath), "lexicalTriageGroup": group,
            "candidateImplementationModules": modules, "historicalFormulaEquivalence": "unverified",
            "supportStatus": "not_claimed_from_path_presence"})
    markers = []
    for leaf in sorted(SPECIAL):
        lp_, rp_ = LOG_PREFIX + leaf, RAW_PREFIX + leaf
        markers.append({"marker": leaf, "logRowsPresent": lp.get(lp_, 0),
            "logValueOccurrences": lo.get(lp_), "rawSnapshotRowsPresent": rp.get(rp_, 0),
            "rawNestedLogOccurrences": ro.get(rp_), "includedInNamedScalarDenominator": False})
    return {"schema": "veyra.historical_formula_path_crosswalk.v1",
        "source": {"runId": 47816824681, "artifactId": 16062205698, "archiveSha256": SOURCE_SHA,
            "archiveBytes": ARCHIVE_BYTES, "parserVersion": parser["version"],
            "manifestSha256": MANIFEST_SHA, "reportSha256": REPORT_SHA, "coverageZipSha256": zip_sha.lower()},
        "denominators": {"logs": FAMILY_ROWS["logs"], "rawSnapshots": FAMILY_ROWS["raw"],
            "rawPlayerSnapshots": pr, "rawSpectatorSnapshots": sr, "namedScalarPaths": len(rows),
            "playerPerspectivePathsObserved": sum(x["rawPlayerSnapshotRowsPresent"] > 0 for x in rows),
            "spectatorPathsObserved": sum(x["rawSpectatorSnapshotRowsPresent"] > 0 for x in rows)},
        "lexicalTriage": {"semanticTaxonomy": False, "groupCounts": dict(sorted(group_counts.items()))},
        "specialMarkers": markers, "paths": rows, "rawValuesEmitted": False,
        "interpretation": "Presence/shape inventory only. Candidate modules are review leads, not direct-consumer proof. No formula values, arithmetic parity, current legality, actor ownership, effect clocks or server acceptance are established."}

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--coverage-archive", type=Path, required=True)
    ap.add_argument("--output", type=Path, required=True)
    args = ap.parse_args()
    zip_sha = sha(args.coverage_archive.read_bytes())
    if zip_sha != ZIP_SHA:
        raise ValueError("coverage artifact ZIP digest mismatch")
    with zipfile.ZipFile(args.coverage_archive) as zf:
        if set(n for n in zf.namelist() if not n.endswith("/")) != {"manifest.json", "coverage_report.md"}:
            raise ValueError("coverage ZIP member set mismatch")
        manifest_bytes = zf.read("manifest.json")
        report_bytes = zf.read("coverage_report.md")
    if sha(manifest_bytes) != MANIFEST_SHA or sha(report_bytes) != REPORT_SHA:
        raise ValueError("coverage ZIP member digest mismatch")
    receipt = build(json.loads(manifest_bytes), zip_sha)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Wrote {len(receipt['paths'])} formula paths; {receipt['denominators']['logs']} logs; {receipt['denominators']['rawSnapshots']} raw snapshots; no raw values emitted.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
