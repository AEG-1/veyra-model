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
    if isinstance(v, st