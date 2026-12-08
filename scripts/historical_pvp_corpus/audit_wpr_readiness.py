#!/usr/bin/env python3
"""Aggregate-only target and leak-safe split audit for the pinned WPR corpus."""
from __future__ import annotations
import argparse, json, math
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable
from scripts.historical_pvp_corpus.analyze_pinned_match_logs import (
    AnalysisError, EXPECTED_ARCHIVE_SHA256, EXPECTED_MANIFEST_SHA256,
    SOURCE_HEAD_SHA, SOURCE_REPORT_SHA256, SOURCE_RUN_ID, exact_integer, sha256_file,
)
SCHEMA = "veyra.historical_pvp_wpr_readiness.v1"
ROWS = {"matches": 29756, "turns": 492520, "raw": 42296}
RECEIPT = {"match_summary_rows": 29756, "combat_log_rows": 7016751,
           "unique_match_ids_in_summaries": 29756, "unique_match_ids_in_logs": 29794,
           "match_ids_present_in_both_families": 29756, "duplicate_match_id_summaries": 0,
           "log_match_ids_without_summary": 38, "summaries_without_logs": 0,
           "summaries_without_match_id": 0, "log_rows_without_match_id": 0}
RESULTS = {"win": "win_candidate", "won": "win_candidate", "victory": "win_candidate",
 "victorious": "win_candidate", "loss": "loss_candidate", "lose": "loss_candidate",
 "lost": "loss_candidate", "defeat": "loss_candidate", "defeated": "loss_candidate",
 "draw": "draw_candidate", "tie": "draw_candidate", "tied": "draw_candidate",
 "unknown": "unknown", "pending": "unknown", "incomplete": "unknown", "undecided": "unknown"}
ROOT_KEYS = ("rootMatchId", "root_match_id", "parentMatchId", "parent_match_id",
             "originMatchId", "origin_match_id", "originalMatchId", "original_match_id",
             "sharedRootId", "shared_root_id")

def state(obj: dict, key: str) -> str:
    if key not in obj: return "missing"
    v = obj[key]
    if v is None: return "null"
    if isinstance(v, bool): return "boolean_true" if v else "boolean_false"
    if isinstance(v, str): return "nonempty_string" if v.strip() else "empty_string"
    if isinstance(v, (int, float)):
        if isinstance(v, float) and not math.isfinite(v): return "number_non_finite"
        return "number_zero" if v == 0 else "number_nonzero"
    if isinstance(v, list): return "array_nonempty" if v else "array_empty"
    if isinstance(v, dict): return "object"
    return "other"

def result_label(v: Any, present: bool = True) -> str:
    if not present: return "missing"
    if v is None: return "null"
    if not isinstance(v, str): return "non_string_or_malformed"
    s = v.strip().casefold().replace("-", "_").replace(" ", "_")
    return RESULTS.get(s, "other_redacted") if s else "empty_string"

def side(v: Any, present: bool = True, draws: bool = True) -> str:
    if not present: return "missing"
    if v is None: return "null"
    if not isinstance(v, str): return "non_string_or_malformed"
    s = v.strip().casefold()
    if not s: return "empty_string"
    allow = {"ally": "ally", "enemy": "enemy"}
    if draws: allow.update({"draw": "draw_candidate", "tie": "draw_candidate"})
    return allow.get(s, "other_redacted")

def data(record: Any, family: str) -> dict:
    d = record.get("d") if isinstance(record, dict) else None
    if not isinstance(d, dict): raise AnalysisError(f"Invalid {family} row data")
    return d

def mid(d: dict) -> str | None:
    v = d.get("matchId")
    return v if isinstance(v, str) and v else None

def root_entries(d: dict) -> list[tuple[str, Any]]:
    out = [("d." + k, d[k]) for k in ROOT_KEYS if k in d]
    s = d.get("state")
    m = s.get("match") if isinstance(s, dict) else None
    if isinstance(m, dict): out.extend(("d.state.match." + k, m[k]) for k in ROOT_KEYS if k in m)
    return out

def root_token(v: Any) -> str | int | None:
    if isinstance(v, str) and v.strip(): return v
    if isinstance(v, int)