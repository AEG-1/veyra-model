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
    if isinstance(v, int) and not isinstance(v, bool) and v > 0: return v
    return None

class UF:
    def __init__(self): self.p = {}; self.rank = {}
    def add(self, x):
        if x not in self.p: self.p[x] = x; self.rank[x] = 0
    def find(self, x):
        self.add(x)
        if self.p[x] != x: self.p[x] = self.find(self.p[x])
        return self.p[x]
    def union(self, a, b):
        a, b = self.find(a), self.find(b)
        if a == b: return
        if self.rank[a] < self.rank[b]: a, b = b, a
        self.p[b] = a
        if self.rank[a] == self.rank[b]: self.rank[a] += 1

def four_way(sizes: list[int]) -> dict:
    bins = [0, 0, 0, 0]
    for n in sorted(sizes, reverse=True):
        i = min(range(4), key=lambda j: (bins[j], j)); bins[i] += n
    return {"four_nonempty_groups_possible": len(sizes) >= 4,
            "candidate_group_match_counts": bins if len(sizes) >= 4 else None,
            "balance_is_not_qualification_evidence": True}

def aggregate_wpr_readiness(matches: Iterable[dict], turns: Iterable[dict], raw: Iterable[dict]) -> dict:
    # Summary rows and duplicate/contradictory labels.
    n_match = missing_match = dup_match = root_rows = root_conflicts = 0
    mids, summaries, labels = set(), {}, defaultdict(lambda: defaultdict(set))
    result_states, winner_states, myside_states, ended_states = Counter(), Counter(), Counter(), Counter()
    first_seen_states, ended_at_states, mykeys = Counter(), Counter(), set()
    root_by_match, root_paths, root_states = defaultdict(set), Counter(), Counter()
    for record in matches:
        n_match += 1; d = data(record, "match"); m = mid(d)
        r = result_label(d.get("result"), "result" in d); w = state(d, "winner")
        ms = side(d.get("mySide"), "mySide" in d, draws=False); e = state(d, "ended")
        result_states[r] += 1; winner_states[w] += 1; myside_states[ms] += 1; ended_states[e] += 1
        first_seen_states[state(d, "firstSeen")] += 1; ended_at_states[state(d, "endedAt")] += 1
        if i[Ý[ÙJÙ]
^RÙ^HKÝH[È^RÙ^HKÝ\

N^ZÙ^\ËY
È^RÙ^HJBÛÝÈHÙ]

BÜ[ÛÝÙ[Y\Ê
NÛÝÜÝÜÈ
ÏHNÈÛÝÜ]ÖÜH
ÏHNÈÛÝÜÝ]\ÖÜÝ]JÈKWH
ÏHBÚÙ[HÛÝÝÚÙ[BYÚÙ[\ÈÝÛNÛÝËY
ÚÙ[BY[ÛÝÊHNÛÝØÛÛXÝÈ
ÏHBYH\ÈÛNZ\ÜÚ[×ÛX]Ú
ÏHNÈÛÛ[YBÜË[

\Ý[K
Ú[\ÊK
^TÚYH\ÊK
[YJJNX[ÖÛWVÚ×KY
BYÛÝÎÛÝØWÛX]ÚÛWK\]JÛÝÊBYH[Ý[[X\Y\Î\ÛX]Ú
ÏHNÈÛÛ[YBZYËY
JNÈÝ[[X\Y\ÖÛWHHÈ\Ý[^TÚYH\ßBÛÛXÝÈHÛÝ[\ÈÜY[È[X[Ë[Y\Ê
HÜË[È[Y[Ë][\Ê
HY[[ÊHJBÈ\][XÝÜ[ÝËZÙ^HØ[Y]HÜ\Ý\H\ÛZ\ÜÚ[×ÛX]ÚH\ÛZ\ÜÚ[×ÚYHXÝÜÜÝÜÈHXÝÜØYHXÝÜÞ\ÈH\ÛZYË\ÚÙ^HHÙ]

KÛÝ[\
NÈXÝÜÚYËXÝÜÛX]Ú\ÈHÙ]

KY][XÝ
Ù]
B\ÝÜÝ]\Ë\Û×ÜÝ]\ÈHÛÝ[\
KÛÝ[\
NÈXÝÜÝYHQ
BÜH[ZYÎXÝÜÝYY

HJJBÜXÛÜ[\ÎÝ\
ÏHNÈH]JXÛÜ\NÈHHZY

BYHÙ]
YBYH\ÈÛN\ÛZ\ÜÚ[×ÛX]Ú
ÏHB[ÙN\ÛZYËY
JBY\Ú[Ý[ÙJYÝH[YÝ\

N\ÚÙ^VÊKY
WH
ÏHB[ÙN\ÛZ\ÜÚ[×ÚY
ÏHB\ÝÜÝ]\ÖÜÝ]JWH
ÏHNÈ\Û×ÜÝ]\ÖÜÝ]J\ÈWH
ÏHBHÙ]
\NÈXÝÜH^XÝÚ[YÙ\Ù]
\Ù\YJHY\Ú[Ý[ÙJXÝ
H[ÙHÛBYXÝÜ\ÈÛHÜXÝÜHÜH\ÈÛNXÝÜØY
ÏHBYXÝÜOHXÝÜÞ\È
ÏHBÛÛ[YBXÝÜÜÝÜÈ
ÏHNÈXÝÜÚYËY
XÝÜNÈXÝÜÛX]Ú\ÖØXÝÜKY
JBYH[ZYÎXÝÜÝY[[Û
HXÝÜK
HJJBXÝÜÜÜ[[ÈHÝ[J[HHÜ[XÝÜÛX]Ú\Ë[Y\Ê
JJBXÝÜØÛÛ\Û[ÈHÛÝ[\XÝÜÝY[

HJJHÜH[ZYÊBXÝÜÜÚ^\ÈHÛÜY
XÝÜØÛÛ\Û[Ë[Y\Ê
K]\ÙOUYJBactor == 0: actor_zero += 1
            continue
        actor_rows += 1; actor_ids.add(actor); actor_matches[actor].add(m); match_actors[m].add(actor)
        if m in mids: actor_uf.union(("a", actor), ("m", m))
    actor_spanning = sum(len(mys) > 1 for ms in actor_matches.values())
    actor_components = Counter(actor_uf.find(("m", m)) for m in mids)
    actor_sizes = sorted(actor_components.values(), reverse=True)


    # Raw snapshots. Explicit spectator exclusion is required for player labels.
    n_raw = raw_missing_match = player_rows = spectator_rows = perspective_unknown = 0
    raw_mids, player_mids, spectator_mids = set(), set(), set()
    winner_sides, viewer_sides, ended_values, spectator_states, raw_t_states = Counter(), Counter(), Counter(), Counter(), Counter()
    player_outcomes, outcomes_by_match = Counter(), defaultdict(set)
    raw_key, raw_key_rows, raw_key_missing = Counter(), 0, 0
    raw_root_by_match = defaultdict(set); raw_root_rows = 0
    for record in raw:
        n_raw += 1; d = data(record, "raw"); m = mid(d)
        if m is None: raw_missing_match += 1
        else: raw_mids.add(m)
        s = d.get("state") if isinstance(d.get("state"), dict) else {}
        ms = s.get("match") if isinstance(s.get("match"), dict) else {}
        vw = s.get("viewer") if isinstance(s.get("viewer"), dict) else {}
        ws = side(ms.get("winner_side"), "winner_side" in ms)
        vs = side(vw.get("side"), "side" in vw, draws=False)
        winner_sides[ws] += 1; viewer_sides[vs] += 1
        ended = ms.get("ended"); ended_values["true" if ended is True else "false" if ended is False else "missing_or_other"] += 1
        spectator_states[state(vw, "is_spectator")] += 1; raw_t_statesState(d, "t")] += 1
        ll = exact_integer(s.get("last_log_id")); tn = exact_integer(ms.get("turn_no"))
        side_key = vw.get("side")
        if m and ll is not None and tn is not None and isinstance(side_key, str):
            raw_key[[, ll, tn, side_key] += 1; raw_key_rows += 1
        else: raw_key_missing += 1
        rr = set()
        for p, v in root_entries(d):
            raw_root_rows += 1; tok = root_token(v)
            if tok is not None: rr.add(tok)
        if m and rr: raw_root_by_match[m].update(rr)
        spec = vw.get("is_spectator")
        if spec is True:
            spectator_rows += 1
            if m: spectator_mids.add(m)
            player_outcomes["spectator_excluded"] += 1; continue
        if spec is not False:
            perspective_unknown += 1; player_outcomes["perspective_unknown"] += 1; continue
        player_rows += 1
        if m: player_mids.add(m)
        if vs not in ("ally", "enemy"):
            player_outcomes["player_side_unknown"] += 1; continue
        if ended is not True:
            player_outcomes["not_confirmed_terminal"] += 1; continue
        if ws in ("ally", "enemy"):
            outcome = "viewer_win_candidate" if ws == vs else "viewer_loss_candidate"
        elif ws == "draw_candidate": outcome = "draw_candidate"
        elif ws == "empty_string": outcome = "ended_without_winner_side_unknown"
        else: outcome = "winner_side_other_or_malformed"
        player_outcomes[outcome] += 1
        if outcome in ("viewer_win_candidate", "viewer_loss_candidate", "draw_candidate") and m:
            outcomes_by_match[m].add(outcome)
    outcome_conflicts = sum(len(v) > 1 for v in outcomes_by_match.values())
    candidate_label_matches = set(outcomes_by_match)
    candidate_rows = sum(player_outcomes[k] for k in ("viewer_win_candidate", "viewer_loss_candidate", "draw_candidate"))

