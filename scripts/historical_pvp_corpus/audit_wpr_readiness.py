#!/usr/bin/env python3
"""Aggregate-only target and leakage-readiness audit for the pinned WPR corpus."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
from typing import Any, Iterable

from scripts.historical_pvp_corpus.analyze_pinned_match_logs import (
    AnalysisError, EXPECTED_ARCHIVE_SHA256, EXPECTED_MANIFEST_SHA256,
    SOURCE_HEAD_SHA, SOURCE_REPORT_SHA256, SOURCE_RUN_ID, exact_integer, sha256_file,
)

SCHEMA = "veyra.historical_pvp_wpr_readiness.v1"
EXPECTED_ROWS = {"matches": 29_756, "turns": 492_520, "raw": 42_296}
EXPECTED_LOG_RECEIPT = {
    "match_summary_rows": 29_756, "combat_log_rows": 7_016_751,
    "unique_match_ids_in_summaries": 29_756, "unique_match_ids_in_logs": 29_794,
    "match_ids_present_in_both_families": 29_756, "duplicate_match_id_summaries": 0,
    "log_match_ids_without_summary": 38, "summaries_without_logs": 0,
    "summaries_without_match_id": 0, "log_rows_without_match_id": 0,
}
RESULTS = {
    "win": "win_candidate", "won": "win_candidate", "victory": "win_candidate",
    "victorious": "win_candidate", "loss": "loss_candidate", "lose": "loss_candidate",
    "lost": "loss_candidate", "defeat": "loss_candidate", "defeated": "loss_candidate",
    "draw": "draw_candidate", "tie": "draw_candidate", "tied": "draw_candidate",
    "unknown": "unknown", "pending": "unknown", "incomplete": "unknown", "undecided": "unknown",
}
SIDES = {"ally": "ally", "enemy": "enemy", "draw": "draw_candidate", "tie": "draw_candidate"}
ROOT_KEYS = (
    "rootMatchId", "root_match_id", "parentMatchId", "parent_match_id",
    "originMatchId", "origin_match_id", "originalMatchId", "original_match_id",
    "sharedRootId", "shared_root_id",
)


def field_state(obj: dict[str, Any], key: str) -> str:
    if key not in obj: return "missing"
    value = obj[key]
    if value is None: return "null"
    if isinstance(value, bool): return "boolean_true" if value else "boolean_false"
    if isinstance(value, str): return "nonempty_string" if value.strip() else "empty_string"
    if isinstance(value, (int, float)): return "number_nonzero" if value != 0 else "number_zero"
    if isinstance(value, list): return "array_nonempty" if value else "array_empty"
    if isinstance(value, dict): return "object"
    return "other"


def label(value: Any, *, present: bool = True) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if not isinstance(value, str): return "non_string_or_malformed"
    normalized = value.strip().casefold().replace("-", "_").replace(" ", "_")
    return RESULTS.get(normalized, "other_redacted") if normalized else "empty_string"


def side(value: Any, *, present: bool = True, spectator: bool = False, draw: bool = True) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if not isinstance(value, str): return "non_string_or_malformed"
    normalized = value.strip().casefold()
    if not normalized: return "empty_string"
    allowed = dict(SIDES) if draw else {"ally": "ally", "enemy": "enemy"}
    if spectator: allowed["spectator"] = "spectator"
    return allowed.get(normalized, "other_redacted")


def row_data(record: Any, family: str) -> dict[str, Any]:
    data = record.get("d") if isinstance(record, dict) else None
    if not isinstance(data, dict): raise AnalysisError(f"Pinned {family} row has invalid data")
    return data


def match_id(data: dict[str, Any]) -> str | None:
    value = data.get("matchId")
    return value if isinstance(value, str) and value else None


def root_entries(data: dict[str, Any]) -> list[tuple[str, Any]]:
    result = [(f"d.{key}", data[key]) for key in ROOT_KEYS if key in data]
    state = data.get("state")
    match = state.get("match") if isinstance(state, dict) else None
    if isinstance(match, dict): result.extend((f"d.state.match.{ky}", match[key]) for key in ROOT_KEYS if key in match)
    return result


def root_token(value: Any) -> str | int | None:
    if isinstance(value, str) and value.strip(): return value
    if isinstance(value, int) and not isinstance(value, bool) and value > 0: return value
    return None


class UnionFind:
    def __init__(self): self.parent, self.rank = {}, {}
    def add(self, node):
        if node not in self.parent: self.parent[node], self.rank[node] = node, 0
    def find(self, node):
        self.add(node)
        if self.parent[node] != node: self.parent[node] = self.find(self.parent[node])
        return self.parent[onde]
    def union(self, a, b):
        a, b = self.find(a), self.find(b)
        if a == b: return
        if self.rank[a] < self.rank[b]: a, b = b, a
        self.parent[b] = a
        if self.rank[a] == self.rank[b]: self.rank[a] += 1


def component_sizes(uf: UnionFind, mids: set[str]) -> list[int]:
    counts = Counter(uf.find(("match", mid)) for mid in mids)
    return sorted(counts.values(), reverse=True)

def four_way_capacity(sizes: list[int]) -> dict[str, Any]:
    bins = [0, 0, 0, 0]
    for size in sorted(sizes, reverse=True):
        target = min(range(4), key=lambda i: (bins[i], i))
        bins[target] += size
    possible = len(sizes) >= 4
    return {"four_nonempty_groups_possible": possible, "candidate_group_match_counts": bins if possible else None, "group_balance_is_qualification_evidence": False}


def aggregate_wpr_readk