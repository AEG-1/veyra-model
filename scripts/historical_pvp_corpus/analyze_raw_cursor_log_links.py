#!/usr/bin/env python3
"""Aggregate-only same-match linkage of raw snapshot cursor candidates to logs.

Identifiers are transient join keys only. No source values, IDs, text, timestamps,
actor identity, cursor semantics or permission conclusions are emitted.
"""
from __future__ import annotations
import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import sys
from typing import Any, Iterable, Iterator

try:
    from .audit_raw_privacy import (PINNED_ARCHIVE_SHA256, PINNED_MANIFEST_SHA256,
        PINNED_SOURCE_HEAD_SHA, PINNED_SOURCE_RUN_ID, sha256_file)
except ImportError:
    from audit_raw_privacy import (PINNED_ARCHIVE_SHA256, PINNED_MANIFEST_SHA256,
        PINNED_SOURCE_HEAD_SHA, PINNED_SOURCE_RUN_ID, sha256_file)

SCHEMA = "veyra.historical_pvp_raw_cursor_log_linkage.v1"
ROWS = {"raw": 42_296, "logs": 7_016_751}
PARQUET = {
    "raw": ("raw.parquet", 42_296, "766137234de96b43ec684702299c6f8cd14c57b52bbe1e67f87d565b9a5d7d1c"),
    "logs": ("logs.parquet", 7_016_751, "a994910a2c5cfeabcabda7e4c6ba29025672a1786dea3693e8c7fa513869a90d"),
}
BAD_NUMBER = object()

class CursorLogLinkError(ValueError):
    pass

def _constant(_: str) -> object:
    return BAD_NUMBER

def _get(obj: Any, key: str) -> tuple[bool, Any]:
    return (True, obj[key]) if isinstance(obj, dict) and key in obj else (False, None)

def _path(obj: Any, dotted: str) -> tuple[bool, Any]:
    for key in dotted.split("."):
        present, obj = _get(obj, key)
        if not present:
            return False, None
    return True, obj

def _path_shape(obj: Any, dotted: str) -> str:
    """Classify the field or the first non-object parent that blocks traversal."""
    parts = dotted.split(".")
    current = obj
    for index, key in enumerate(parts):
        present, value = _get(current, key)
        if not present:
            return "missing" if index == len(parts) - 1 else "parent_missing"
        if index == len(parts) - 1:
            return _state(True, value)
        if not isinstance(value, dict):
            return "parent_" + _state(True, value)
        current = value
    raise AssertionError("unreachable path-shape traversal")

def _state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if value is BAD_NUMBER: return "malformed_nonstandard_number"
    if isinstance(value, bool): return "boolean_true" if value else "boolean_false"
    if isinstance(value, (int, float)):
        if isinstance(value, float) and not math.isfinite(value): return "malformed_nonfinite_number"
        if value == 0: return "number_zero"
        return "number_positive" if value > 0 else "number_negative"
    if isinstance(value, str): return "empty_string" if not value.strip() else "nonempty_string"
    if isinstance(value, list): return "empty_array" if not value else "nonempty_array"
    if isinstance(value, dict): return "empty_object" if not value else "nonempty_object"
    return "malformed_other_type"

def _match(value: Any) -> tuple[str, str] | None:
    # Match identifiers use the same typed, non-coercing key contract as log IDs.
    return _ident(value)

def _ident(value: Any) -> tuple[str, str] | None:
    if value is None or isinstance(value, bool) or value is BAD_NUMBER: return None
    if isinstance(value, str): return ("s", value) if value.strip() else None
    if isinstance(value, int): return ("n", str(value))
    if isinstance(value, float) and math.isfinite(value):
        return ("n", str(int(value))) if value.is_integer() else ("n", repr(value))
    return None

def summarize_cursor_log_links(raw_records: Iterable[dict[str, Any]], log_records: Iterable[dict[str, Any]],
                               *, expected_raw_rows: int = ROWS["raw"],
                               expected_log_rows: int = ROWS["logs"]) -> dict[str, Any]:
    if not isinstance(expected_raw_rows, int) or expected_raw_rows < 0 or not isinstance(expected_log_rows, int) or expected_log_rows < 0:
        raise CursorLogLinkError("row denominator is invalid")
    raw_rows = log_rows = raw_cursor_count = cursor_no_match = new_id_count = new_id_no_match = item_count = valid_item_ids = 0
    raw_match_states, cursor_states, array_states = Counter(), Counter(), Counter()
    raw_state_shapes, raw_state_match_shapes = Counter(), Counter()
    item_states, item_id_states, item_time_states = Counter(), Counter(), Counter()
    raw_turn_states, raw_time_states = Counter(), Counter()
    candidates: dict[tuple[tuple[str, str], tuple[str, str]], Counter[str]] = defaultdict(Counter)
    raw_match_rows: Counter[tuple[str, str]] = Counter()
    raw_matches: set[tuple[str, str]] = set()

    for row in raw_records:
        if not isinstance(row, dict) or not isinstance(row.get("d"), dict):
            raise CursorLogLinkError("raw row is not an object with object payload")
        raw_rows += 1
        mp, mv = _path(row, "d.matchId"); raw_match_states[_state(mp, mv)] += 1
        mk = _match(mv) if mp else None
        if mk is not None: raw_matches.add(mk); raw_match_rows[mk] += 1
        state_present, state_value = _get(row["d"], "state")
        raw_state_shapes[_state(state_present, state_value)] += 1
        raw_state_match_shapes[_path_shape(row, "d.state.match")] += 1
        cp, cv = _path(row, "d.state.last_log_id"); cursor_states[_state(cp, cv)] += 1
        ck = _ident(cv) if cp else None
        if ck is not None:
            raw_cursor_count += 1
            if mk is None: cursor_no_match += 1
            else: candidates[(mk, ck)]["last_log_id"] += 1
        ap, av = _path(row, "d.state.new_logs"); array_states[_state(ap, av)] += 1
        if ap and isinstance(av, list):
            for item in av:
                item_count += 1
                if not isinstance(item, dict): item_states["malformed_non_object"] += 1; continue
                item_states["object"] += 1
                ip, iv = _get(item, "id"); item_id_states[_state(ip, iv)] += 1
                tp, tv = _get(item, "datetime"); item_time_states[_state(tp, tv)] += 1
                ik = _ident(iv) if ip else None
                if ik is None: continue
                valid_item_ids += 1; new_id_count += 1
                if mk is None: new_id_no_match += 1
                else: candidates[(mk, ik)]["new_logs_id"] += 1
        tp, tv = _path(row, "d.state.match.turn_no"); raw_turn_states[_state(tp, tv)] += 1
        tp, tv = _path(row, "d.t"); raw_time_states[_state(tp, tv)] += 1

    if raw_rows != expected_raw_rows: raise CursorLogLinkError("raw row denominator does not reconcile")
    for counter in (raw_match_states, cursor_states, array_states, raw_turn_states, raw_time_states,
                    raw_state_shapes, raw_state_match_shapes):
        if sum(counter.values()) != raw_rows: raise CursorLogLinkError("raw row-state denominator does not reconcile")
    if sum(item_states.values()) != item_count or sum(item_id_states.values()) != item_states["object"] or sum(item_time_states.values()) != item_states["object"]:
        raise CursorLogLinkError("new_logs item/field denominators do not reconcile")
    if raw_cursor_count != sum(v["last_log_id"] for v in candidates.values()) + cursor_no_match:
        raise CursorLogLinkError("last_log_id candidate count does not reconcile")
    if new_id_count != sum(v["new_logs_id"] for v in candidates.values()) + new_id_no_match:
        raise CursorLogLinkError("new_logs ID candidate count does not reconcile")

    candidate_pairs = set(candidates)
    hits = {"logId": Counter(), "id": Counter()}
    log_match_states, log_id_states, log_logid_states = Counter(), Counter(), Counter()
    log_turn_states, log_time_states, alias_states = Counter(), Counter(), Counter()
    raw_matches_in_logs: set[tuple[str, str]] = set()
    for row in log_records:
        if not isinstance(row, dict) or not isinstance(row.get("d"), dict):
            raise CursorLogLinkError("log row is not an object with object payload")
        log_rows += 1
        mp, mv = _path(row, "d.matchId"); log_match_states[_state(mp, mv)] += 1
        mk = _match(mv) if mp else None
        if mk is not None and mk in raw_matches: raw_matches_in_logs.add(mk)
        ip, iv = _path(row, "d.id"); idk = _ident(iv) if ip else None; log_id_states[_state(ip, iv)] += 1
        lp, lv = _path(row, "d.logId"); logk = _ident(lv) if lp else None; log_logid_states[_state(lp, lv)] += 1
        alias_states["equal" if idk is not None and logk is not None and idk == logk else
                     "different" if idk is not None and logk is not None else
                     "id_only_valid" if idk is not None else
                     "logId_only_valid" if logk is not None else "neither_valid"] += 1
        tp, tv = _path(row, "d.turnNo"); log_turn_states[_state(tp, tv)] += 1
        tp, tv = _path(row, "d.dt"); log_time_states[_state(tp, tv)] += 1
        if mk is None: continue
        if idk is not None and (mk, idk) in candidate_pairs: hits["id"][(mk, idk)] += 1
        if logk is not None and (mk, logk) in candidate_pairs: hits["logId"][(mk, logk)] += 1

    if log_rows != expected_log_rows: raise CursorLogLinkError("logs row denominator does not reconcile")
    for counter in (log_match_states, log_id_states, log_logid_states, log_turn_states, log_time_states, alias_states):
        if sum(counter.values()) != log_rows: raise CursorLogLinkError("logs row-state denominator does not reconcile")

    outcomes: dict[str, Any] = {}
    for alias in ("logId", "id"):
        per_kind: dict[str, Counter[str]] = defaultdict(Counter)
        occurrences: Counter[str] = Counter()
        for pair, kinds in candidates.items():
            n = hits[alias].get(pair, 0)
            label = "no_log_row" if n == 0 else "one_log_row" if n == 1 else "ambiguous_multiple_log_rows"
            for kind, count in kinds.items(): per_kind[kind][label] += count; occurrences[kind] += count
        outcomes[alias] = {kind: {"candidate_occurrences": occurrences[kind],
                            "join_outcomes": dict(sorted(counts.items()))}
                           for kind, counts in sorted(per_kind.items())}
    raw_rows_valid_match = sum(raw_match_rows.values())
    raw_rows_match_found = sum(n for mk, n in raw_match_rows.items() if mk in raw_matches_in_logs)
    if raw_rows_match_found + (raw_rows_valid_match - raw_rows_match_found) != raw_rows_valid_match:
        raise CursorLogLinkError("raw match-ID family join denominator does not reconcile")

    return {
        "schema": SCHEMA, "rows": {"raw": raw_rows, "logs": log_rows},
        "raw": {
            "match_id_states": dict(sorted(raw_match_states.items())),
            "state_parent_shape_states": dict(sorted(raw_state_shapes.items())),
            "state_match_parent_shape_states": dict(sorted(raw_state_match_shapes.items())),
            "last_log_id_states": dict(sorted(cursor_states.items())),
            "new_logs_array_states": dict(sorted(array_states.items())),
            "new_logs_items": {"occurrences": item_count, "shape_states": dict(sorted(item_states.items())),
                "id_states": dict(sorted(item_id_states.items())), "datetime_shape_states": dict(sorted(item_time_states.items())),
                "valid_id_occurrences": valid_item_ids},
            "candidate_occurrences": {"last_log_id": raw_cursor_count, "new_logs_id": new_id_count},
            "candidate_occurrences_without_valid_match_id": {"last_log_id": cursor_no_match, "new_logs_id": new_id_no_match},
            "raw_rows_with_valid_match_id": raw_rows_valid_match,
            "raw_rows_whose_match_id_occurs_in_logs": raw_rows_match_found,
            "distinct_raw_match_ids": len(raw_matches), "distinct_raw_match_ids_found_in_logs": len(raw_matches_in_logs),
            "turn_no_shape_states": dict(sorted(raw_turn_states.items())),
            "timestamp_shape_states": dict(sorted(raw_time_states.items())),
        },
        "logs": {"match_id_states": dict(sorted(log_match_states.items())), "id_states": dict(sorted(log_id_states.items())),
            "logId_states": dict(sorted(log_logid_states.items())), "turn_no_shape_states": dict(sorted(log_turn_states.items())),
            "timestamp_shape_states": dict(sorted(log_time_states.items())), "id_vs_logId_same_row": dict(sorted(alias_states.items()))},
        "candidate_linkage": outcomes,
        "scope": {"join_scope": "same_match_id_transient_only", "raw_identifiers_emitted": False,
            "timestamps_emitted": False, "cursor_semantics_established": False, "time_order_inferred": False,
            "actor_identity_or_permission_inferred": False},
        "limitations": [
            "A same-match ID co-occurrence is a structural candidate link, not authentication or server-semantic evidence.",
            "Matching last_log_id or new_logs[].id to logs.d.logId or logs.d.id does not prove a durable cursor, sequence, completeness boundary or replay token.",
            "Timestamp fields are counted by type/shape only; units, timezone and ordering remain unverified.",
            "Raw snapshot perspective does not establish the authenticated or authorized actor.",
        ],
    }

def _read_manifest(directory: Path) -> tuple[dict[str, Any], str]:
    path = Path(directory) / "manifest.json"
    if not path.is_file(): raise CursorLogLinkError("pinned artifact is missing manifest.json")
    digest = sha256_file(path)
    if digest != PINNED_MANIFEST_SHA256: raise CursorLogLinkError("pinned manifest digest differs from pinned receipt")
    try: manifest = json.loads(path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error: raise CursorLogLinkError("manifest is not valid UTF-8 JSON") from error
    if not isinstance(manifest, dict) or not isinstance(manifest.get("archive"), dict) or manifest["archive"].get("sha256") != PINNED_ARCHIVE_SHA256:
        raise CursorLogLinkError("pinned archive digest differs from receipt")
    return manifest, digest

def _iter_parquet(path: Path, family: str, expected: int) -> Iterator[dict[str, Any]]:
    try:
        import pyarrow as pa
        import pyarrow.parquet as pq
    except ImportError as error: raise CursorLogLinkError("pyarrow==18.1.0 is required") from error
    parquet = pq.ParquetFile(path)
    if parquet.metadata.num_rows != expected or "original_json" not in parquet.schema_arrow.names or not pa.types.is_string(parquet.schema_arrow.field("original_json").type):
        raise CursorLogLinkError(f"{family}: Parquet schema or denominator mismatch")
    seen = 0
    for batch in parquet.iter_batches(batch_size=8192, columns=["original_json"]):
        for raw in batch.column(0).to_pylist():
            if not isinstance(raw, str): raise CursorLogLinkError(f"{family}: original_json is not text")
            try: row = json.loads(raw, parse_constant=_constant)
            except json.JSONDecodeError as error: raise CursorLogLinkError(f"{family}: malformed original_json") from error
            if not isinstance(row, dict): raise CursorLogLinkError(f"{family}: original_json root is not an object")
            seen += 1; yield row
    if seen != expected: raise CursorLogLinkError(f"{family}: iterated row count mismatch")

def build_report(directory: Path) -> dict[str, Any]:
    manifest, manifest_digest = _read_manifest(directory)
    parquet_info = manifest.get("parquet"); totals = manifest.get("totals", {}).get("family_counts") if isinstance(manifest.get("totals"), dict) else None
    if not isinstance(parquet_info, dict) or not isinstance(totals, dict): raise CursorLogLinkError("manifest Parquet family inventory missing")
    paths = {}
    for family, (name, rows, digest) in PARQUET.items():
        info = parquet_info.get(family); path = Path(directory) / name
        if not isinstance(info, dict) or info.get("path") != name or info.get("rows") != rows or info.get("sha256") != digest or totals.get(family) != rows:
            raise CursorLogLinkError(f"{family}: descriptor differs from pinned Parquet identity")
        if not path.is_file() or sha256_file(path) != digest: raise CursorLogLinkError(f"{family}: file digest differs from pinned identity")
        paths[family] = path
    report = summarize_cursor_log_links(_iter_parquet(paths["raw"], "raw", ROWS["raw"]), _iter_parquet(paths["logs"], "logs", ROWS["logs"]))
    report["source"] = {"workflow_run_id": PINNED_SOURCE_RUN_ID, "source_head_sha": PINNED_SOURCE_HEAD_SHA,
        "source_archive_sha256": PINNED_ARCHIVE_SHA256, "manifest_sha256": manifest_digest,
        "raw_parquet_sha256": PARQUET["raw"][2], "logs_parquet_sha256": PARQUET["logs"][2],
        "raw_parquet_bytes": paths["raw"].stat().st_size, "logs_parquet_bytes": paths["logs"].stat().st_size,
        "analysis_code_sha256": sha256_file(Path(__file__)),
        "raw_rows": ROWS["raw"], "logs_rows": ROWS["logs"]}
    return report

def render_markdown(report: dict[str, Any]) -> str:
    source, raw, logs = report["source"], report["raw"], report["logs"]
    lines = ["# Pinned raw snapshot / log candidate-linkage census", "",
        "Aggregate-only structural analysis. Candidate IDs and match identifiers are transient join keys and are never emitted.",
        "", f"- Source run: {source['workflow_run_id']}", f"- Source archive SHA-256: {source['source_archive_sha256']}",
        f"- Manifest SHA-256: {source['manifest_sha256']}", f"- Analyzer code SHA-256: {source['analysis_code_sha256']}",
        f"- Raw Parquet: {source['raw_rows']:,} rows / {source['raw_parquet_bytes']:,} bytes",
        f"- Logs Parquet: {source['logs_rows']:,} rows / {source['logs_parquet_bytes']:,} bytes",
        "", "## Same-match candidate outcomes", "", "| Raw candidate | Logs field | Outcome | Occurrences |", "|---|---|---|---:|"]
    for kind, label in (("last_log_id", "raw last_log_id"), ("new_logs_id", "raw new_logs[].id")):
        for alias in ("logId", "id"):
            entry = report["candidate_linkage"].get(alias, {}).get(kind)
            if entry:
                for outcome, count in entry["join_outcomes"].items(): lines.append(f"| {label} | logs.d.{alias} | {outcome} | {count:,} |")
    lines.extend(["", "## Log identifier aliases", "", "| Relationship | Rows |", "|---|---:|"])
    for state, count in logs["id_vs_logId_same_row"].items(): lines.append(f"| logs.d.id vs logs.d.logId: {state} | {count:,} |")
    lines.extend(["", "## Raw field-state denominators", "", "| Field | State | Rows |", "|---|---|---:|"])
    for field, states in (("d.matchId", raw["match_id_states"]),
                          ("d.state", raw["state_parent_shape_states"]),
                          ("d.state.match", raw["state_match_parent_shape_states"]),
                          ("d.state.last_log_id", raw["last_log_id_states"]),
                          ("d.state.new_logs", raw["new_logs_array_states"])):
        for state, count in states.items(): lines.append(f"| {field} | {state} | {count:,} |")
    lines.extend(["", "## Interpretation limits", ""])
    lines.extend(f"- {item}" for item in report["limitations"])
    return "\n".join(lines) + "\n"

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", type=Path, required=True)
    parser.add_argument("--output-json", type=Path, required=True)
    parser.add_argument("--markdown", type=Path, required=True)
    args = parser.parse_args()
    try:
        report = build_report(args.artifact_dir)
        args.output_json.parent.mkdir(parents=True, exist_ok=True); args.markdown.parent.mkdir(parents=True, exist_ok=True)
        args.output_json.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        args.markdown.write_text(render_markdown(report), encoding="utf-8")
    except (CursorLogLinkError, OSError) as error:
        print(f"cursor/log analysis failed: {error}", file=sys.stderr); return 2
    print(f"Wrote aggregate-only cursor/log linkage to {args.output_json}")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
