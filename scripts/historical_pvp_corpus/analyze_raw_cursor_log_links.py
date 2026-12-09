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

R246_EMBEDDED_KIND_ALLOWLIST = frozenset((
    "attack", "passive", "status", "advanced_resource", "support",
    "npc_support", "heal", "revive", "splash", "npc_skill_damage",
))
MAX_JOINED_EVENT_SIGNATURES = 512

# The standalone log taxonomy is the existing fixed R244/R246 match-log
# projection. Unknown source strings are collapsed, never serialized.
LOG_EVENT_KIND_MAP = {
    "attack": "attack", "damage": "damage", "heal": "heal",
    "effect": "effect",
    "effect_apply": "effect_apply", "effect_applied": "effect_apply",
    "apply_effect": "effect_apply",
    "effect_tick": "effect_tick", "tick_effect": "effect_tick",
    "effect_expire": "effect_expire", "expire_effect": "effect_expire",
    "effect_clear": "effect_clear", "clear_effect": "effect_clear",
    "revive": "revive", "death": "death", "shield": "shield",
    "buff": "buff", "debuff": "debuff", "resource": "resource",
    "turn": "turn", "status": "status", "skill": "skill",
    "critical": "critical", "crit": "critical", "counter": "counter",
    "retaliation": "retaliation", "passive": "passive",
}


def _member_shape(parent: Any, key: str) -> str:
    if not isinstance(parent, dict):
        return "not_applicable"
    if key not in parent:
        return "absent"
    value = parent[key]
    if value is None:
        return "null"
    if isinstance(value, dict):
        return "empty_object" if not value else "nonempty_object"
    return "malformed_type"


def _side_bucket(parent: Any, key: str) -> str:
    if not isinstance(parent, dict):
        return "not_applicable"
    if key not in parent:
        return "missing"
    value = parent[key]
    if value is None:
        return "null"
    if isinstance(value, str):
        return value if value in ("ally", "enemy") else "other_string"
    return "malformed_type"


def _embedded_kind_bucket(details: Any) -> str:
    if not isinstance(details, dict):
        return "untyped"
    if "kind" not in details:
        return "missing"
    value = details["kind"]
    if value is None:
        return "null"
    if not isinstance(value, str):
        return "malformed_type"
    if not value.strip():
        return "empty_string"
    return value if value in R246_EMBEDDED_KIND_ALLOWLIST else "other_kind"


def _standalone_kind_bucket(parent: Any, key: str) -> str:
    if not isinstance(parent, dict):
        return "parent_not_object"
    if key not in parent:
        return "missing"
    value = parent[key]
    if value is None:
        return "null"
    if not isinstance(value, str):
        return "malformed_type"
    normalized = value.strip().casefold().replace("-", "_").replace(" ", "_")
    if not normalized:
        return "empty_string"
    return LOG_EVENT_KIND_MAP.get(normalized, "other_kind")


def _raw_embedded_event_signature(item: dict[str, Any]) -> tuple[str, ...]:
    details = item.get("details")
    actor = details.get("actor") if isinstance(details, dict) else None
    target = details.get("target") if isinstance(details, dict) else None
    return (
        _embedded_kind_bucket(details),
        _member_shape(item, "details"),
        _member_shape(details, "actor"),
        _side_bucket(actor, "side"),
        _member_shape(details, "target"),
        _side_bucket(target, "side"),
        _member_shape(details, "skill"),
        _member_shape(details, "formula"),
    )


def _standalone_log_signature(data: dict[str, Any]) -> tuple[str, ...]:
    details = data.get("details")
    actor = details.get("actor") if isinstance(details, dict) else None
    target = details.get("target") if isinstance(details, dict) else None
    return (
        _standalone_kind_bucket(data, "kind"),
        _member_shape(data, "details"),
        _standalone_kind_bucket(details, "kind"),
        _member_shape(details, "actor"),
        _side_bucket(actor, "side"),
        _member_shape(details, "target"),
        _side_bucket(target, "side"),
        _member_shape(details, "skill"),
        _member_shape(details, "formula"),
    )


def _joined_event_log_signature(
    raw_signature: tuple[str, ...],
    log_signature: tuple[str, ...],
) -> tuple[str, ...]:
    """Pair bounded categories, not identifiers, raw values or semantic claims."""
    return (
        raw_signature[0],
        log_signature[0],
        log_signature[2],
        f"{raw_signature[1]}__{log_signature[1]}",
        f"{raw_signature[2]}__{log_signature[3]}",
        f"{raw_signature[3]}__{log_signature[4]}",
        f"{raw_signature[4]}__{log_signature[5]}",
        f"{raw_signature[5]}__{log_signature[6]}",
        f"{raw_signature[6]}__{log_signature[7]}",
        f"{raw_signature[7]}__{log_signature[8]}",
    )


_JOINED_SIGNATURE_FIELDS = (
    "embedded_event_kind",
    "standalone_log_top_level_kind",
    "standalone_log_details_kind",
    "details_shape_pair",
    "actor_shape_pair",
    "actor_side_pair",
    "target_shape_pair",
    "target_side_pair",
    "skill_shape_pair",
    "formula_shape_pair",
)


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
    raw_event_signatures_by_pair: dict[tuple[tuple[str, str], tuple[str, str]], Counter[tuple[str, ...]]] = defaultdict(Counter)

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
                if mk is None:
                    new_id_no_match += 1
                else:
                    pair = (mk, ik)
                    candidates[pair]["new_logs_id"] += 1
                    raw_event_signatures_by_pair[pair][_raw_embedded_event_signature(item)] += 1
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
    log_signatures_by_pair: dict[tuple[tuple[str, str], tuple[str, str]], Counter[tuple[str, ...]]] = defaultdict(Counter)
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
        if logk is not None and (mk, logk) in candidate_pairs:
            pair = (mk, logk)
            hits["logId"][pair] += 1
            log_signatures_by_pair[pair][_standalone_log_signature(row["d"])] += 1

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
    # A raw nested item is cross-compared only when its typed (matchId, id)
    # candidate resolves to exactly one standalone logs.d.logId row.
    event_occurrences_by_join_outcome: Counter[str] = Counter()
    candidate_pairs_by_join_outcome: Counter[str] = Counter()
    joined_signature_occurrences: Counter[tuple[str, ...]] = Counter()
    joined_signature_pair_memberships: Counter[tuple[str, ...]] = Counter()
    linked_event_occurrences = 0
    raw_event_candidate_occurrences = 0
    for pair, raw_signatures in raw_event_signatures_by_pair.items():
        log_count = hits["logId"].get(pair, 0)
        outcome = (
            "no_log_row" if log_count == 0 else
            "one_log_row" if log_count == 1 else
            "ambiguous_multiple_log_rows"
        )
        candidate_pairs_by_join_outcome[outcome] += 1
        occurrence_total = sum(raw_signatures.values())
        raw_event_candidate_occurrences += occurrence_total
        event_occurrences_by_join_outcome[outcome] += occurrence_total

        if log_count != 1:
            continue
        log_signatures = log_signatures_by_pair.get(pair, Counter())
        if sum(log_signatures.values()) != 1 or len(log_signatures) != 1:
            raise CursorLogLinkError("unique logId hit does not have exactly one standalone log signature")
        standalone_signature = next(iter(log_signatures))
        pair_joined_signatures: set[tuple[str, ...]] = set()
        for raw_signature, occurrence_count in raw_signatures.items():
            joined_signature = _joined_event_log_signature(raw_signature, standalone_signature)
            joined_signature_occurrences[joined_signature] += occurrence_count
            pair_joined_signatures.add(joined_signature)
            linked_event_occurrences += occurrence_count
            if len(joined_signature_occurrences) > MAX_JOINED_EVENT_SIGNATURES:
                raise CursorLogLinkError("distinct embedded/standalone joined signatures exceed the safety limit")
        for joined_signature in pair_joined_signatures:
            joined_signature_pair_memberships[joined_signature] += 1

    if raw_event_candidate_occurrences != sum(event_occurrences_by_join_outcome.values()):
        raise CursorLogLinkError("embedded event join-outcome denominator does not reconcile")
    if linked_event_occurrences != sum(joined_signature_occurrences.values()):
        raise CursorLogLinkError("uniquely linked event signature occurrence count does not reconcile")
    if sum(candidate_pairs_by_join_outcome.values()) != len(raw_event_signatures_by_pair):
        raise CursorLogLinkError("distinct embedded event candidate pair denominator does not reconcile")

    joined_signatures = []
    for signature in sorted(joined_signature_occurrences):
        item = dict(zip(_JOINED_SIGNATURE_FIELDS, signature))
        item["embedded_event_occurrences"] = int(joined_signature_occurrences[signature])
        item["candidate_pair_signature_memberships"] = int(joined_signature_pair_memberships[signature])
        joined_signatures.append(item)
    embedded_standalone_shape_linkage = {
        "join_key": "typed_same_match_id_plus_new_logs_id_equals_logs_d_logId",
        "raw_event_candidate_pairs": len(raw_event_signatures_by_pair),
        "raw_event_occurrences_with_valid_match_scoped_candidate": raw_event_candidate_occurrences,
        "candidate_pairs_by_join_outcome": {
            key: int(candidate_pairs_by_join_outcome[key])
            for key in ("no_log_row", "one_log_row", "ambiguous_multiple_log_rows")
        },
        "event_occurrences_by_join_outcome": {
            key: int(event_occurrences_by_join_outcome[key])
            for key in ("no_log_row", "one_log_row", "ambiguous_multiple_log_rows")
        },
        "uniquely_linked_event_occurrences": linked_event_occurrences,
        "joined_signature_count": len(joined_signatures),
        "joined_signatures": joined_signatures,
        "maximum_distinct_joined_signatures": MAX_JOINED_EVENT_SIGNATURES,
        "raw_identifiers_or_values_emitted": False,
        "signature_field_values_are_emitted": False,
        "same_match_candidate_link_is_event_identity_or_temporal_proof": False,
    }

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
        "embedded_standalone_event_shape_linkage": embedded_standalone_shape_linkage,
        "scope": {"join_scope": "same_match_id_transient_only", "raw_identifiers_emitted": False,
            "timestamps_emitted": False, "cursor_semantics_established": False, "time_order_inferred": False,
            "actor_identity_or_permission_inferred": False,
            "standalone_event_identity_or_temporal_correspondence_inferred": False,
            "event_semantic_or_formula_equivalence_inferred": False},
        "limitations": [
            "A same-match ID co-occurrence is a structural candidate link, not authentication or server-semantic evidence.",
            "Matching last_log_id or new_logs[].id to logs.d.logId or logs.d.id does not prove a durable cursor, sequence, completeness boundary or replay token.",
            "Timestamp fields are counted by type/shape only; units, timezone and ordering remain unverified.",
            "Raw snapshot perspective does not establish the authenticated or authorized actor.",
            "Shape/category pairs between an embedded item and a unique same-match logId row are structural co-occurrence only; repeated raw identifiers can refer multiple embedded occurrences to one log row, and no event identity, order, time, formula equality or semantic equivalence is inferred.",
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
    linked = report["embedded_standalone_event_shape_linkage"]
    lines.extend([
        "",
        "## Embedded event to standalone log-row shape linkage",
        "",
        f"- Raw nested event candidate pairs: {linked['raw_event_candidate_pairs']:,}",
        f"- Raw event occurrences with a valid same-match candidate: {linked['raw_event_occurrences_with_valid_match_scoped_candidate']:,}",
        f"- Unique standalone log-row links: {linked['candidate_pairs_by_join_outcome']['one_log_row']:,} candidate pairs / {linked['uniquely_linked_event_occurrences']:,} embedded event occurrences",
        f"- Candidate pairs without a log row: {linked['candidate_pairs_by_join_outcome']['no_log_row']:,}",
        f"- Candidate pairs with multiple log rows (ambiguous): {linked['candidate_pairs_by_join_outcome']['ambiguous_multiple_log_rows']:,}",
        "",
        "Paired signature counts are event-occurrence weighted; candidate-pair memberships are counted separately. A repeated embedded identifier may attach multiple event occurrences to one standalone row.",
        "",
        "| Embedded kind bucket | Standalone top-level kind | Standalone details kind | Details shape pair | Actor shape pair | Actor side pair | Target shape pair | Target side pair | Skill shape pair | Formula shape pair | Embedded occurrences | Candidate-pair signature memberships |",
        "|---|---|---|---|---|---|---|---|---|---|---:|---:|",
    ])
    for item in linked["joined_signatures"]:
        fields = (
            "embedded_event_kind", "standalone_log_top_level_kind", "standalone_log_details_kind",
            "details_shape_pair", "actor_shape_pair", "actor_side_pair", "target_shape_pair",
            "target_side_pair", "skill_shape_pair", "formula_shape_pair",
        )
        lines.append("| " + " | ".join(item[key] for key in fields)
            + f" | {item['embedded_event_occurrences']:,} | {item['candidate_pair_signature_memberships']:,} |")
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
