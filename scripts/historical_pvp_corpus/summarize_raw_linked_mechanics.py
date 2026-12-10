#!/usr/bin/env python3
"""Aggregate-only, signal-specific joins from embedded events to standalone logs.

The only cross-family key is the existing typed same-match candidate pair:
raw d.matchId + d.state.new_logs[].id -> logs d.matchId + d.logId.

A unique candidate pair is a structural link, not event identity or chronology.
Repeated embedded occurrences may reference one standalone row. Ambiguous and
missing candidates are counted but excluded from signal-context comparisons.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys
from typing import Any, Iterable

try:
    from .analyze_raw_cursor_log_links import (
        PARQUET,
        ROWS,
        CursorLogLinkError,
        _embedded_kind_bucket,
        _ident,
        _iter_parquet,
        _match,
        _member_shape,
        _read_manifest,
        _side_bucket,
        _standalone_kind_bucket,
        sha256_file,
    )
    from .summarize_event_linked_mechanics import (
        SIGNAL_FIELDS,
        EventLinkedMechanicsError,
        _path_state,
        _signal_is_present,
    )
except ImportError:
    from analyze_raw_cursor_log_links import (
        PARQUET,
        ROWS,
        CursorLogLinkError,
        _embedded_kind_bucket,
        _ident,
        _iter_parquet,
        _match,
        _member_shape,
        _read_manifest,
        _side_bucket,
        _standalone_kind_bucket,
        sha256_file,
    )
    from summarize_event_linked_mechanics import (
        SIGNAL_FIELDS,
        EventLinkedMechanicsError,
        _path_state,
        _signal_is_present,
    )

SCHEMA = "veyra.historical_pvp_raw_linked_mechanics.v2"
MAX_CONTEXT_SIGNATURES_PER_SIGNAL = 1024
VALUE_RELATION_BUCKETS = (
    "same_value", "different_value", "type_mismatch",
    "both_unavailable", "embedded_unavailable", "standalone_unavailable",
)
RAW_CONTEXT_FIELDS = (
    "embedded_event_kind",
    "embedded_details_shape",
    "embedded_actor_shape",
    "embedded_actor_key_state",
    "embedded_actor_side",
    "embedded_target_shape",
    "embedded_target_key_state",
    "embedded_target_side",
    "embedded_skill_shape",
    "embedded_skill_name_state",
    "embedded_skill_id_state",
    "embedded_formula_shape",
)
LOG_CONTEXT_FIELDS = (
    "standalone_top_level_kind",
    "standalone_details_kind",
    "standalone_details_shape",
    "standalone_actor_shape",
    "standalone_actor_key_state",
    "standalone_actor_side",
    "standalone_target_shape",
    "standalone_target_key_state",
    "standalone_target_side",
    "standalone_skill_shape",
    "standalone_skill_name_state",
    "standalone_skill_id_state",
    "standalone_formula_shape",
)
JOIN_OUTCOMES = ("no_log_row", "one_log_row", "ambiguous_multiple_log_rows")


class RawLinkedMechanicsError(ValueError):
    """Raised when pinned inputs or aggregate reconciliation is invalid."""


def _context(parent: dict[str, Any], *, embedded: bool) -> tuple[str, ...]:
    details = parent.get("details") if isinstance(parent.get("details"), dict) else None
    actor = details.get("actor") if isinstance(details, dict) and isinstance(details.get("actor"), dict) else None
    target = details.get("target") if isinstance(details, dict) and isinstance(details.get("target"), dict) else None

    if embedded:
        kind = _embedded_kind_bucket(details)
        prefix = []
    else:
        kind = _standalone_kind_bucket(parent, "kind")
        prefix = [_standalone_kind_bucket(details, "kind")]

    values = [
        kind,
        *prefix,
        _member_shape(parent, "details"),
        _member_shape(details, "actor"),
        _path_state(details, "actor.key"),
        _side_bucket(actor, "side"),
        _member_shape(details, "target"),
        _path_state(details, "target.key"),
        _side_bucket(target, "side"),
        _member_shape(details, "skill"),
        _path_state(details, "skill.name"),
        _path_state(details, "skill.id"),
        _member_shape(details, "formula"),
    ]
    return tuple(values)


def _context_value_tokens(
    event: dict[str, Any],
) -> tuple[
    tuple[str, str] | None, tuple[str, str] | None,
    tuple[str, str] | None, tuple[str, str] | None, tuple[str, str] | None,
]:
    """Return transient typed actor/target/skill tokens; never serialize them."""
    details = event.get("details") if isinstance(event.get("details"), dict) else None
    actor = details.get("actor") if isinstance(details, dict) else None
    target = details.get("target") if isinstance(details, dict) else None
    skill = details.get("skill") if isinstance(details, dict) else None
    actor_key = _ident(actor.get("key")) if isinstance(actor, dict) and "key" in actor else None
    target_key = _ident(target.get("key")) if isinstance(target, dict) and "key" in target else None
    skill_name = _ident(skill.get("name")) if isinstance(skill, dict) and "name" in skill else None
    skill_id = _ident(skill.get("id")) if isinstance(skill, dict) and "id" in skill else None
    skill_cost = _ident(skill.get("cost")) if isinstance(skill, dict) and "cost" in skill else None
    return actor_key, target_key, skill_name, skill_id, skill_cost


def _typed_value_relation(
    embedded: tuple[str, str] | None,
    standalone: tuple[str, str] | None,
) -> str:
    """Compare exact typed scalar values without returning either source value."""
    if embedded is None and standalone is None:
        return "both_unavailable"
    if embedded is None:
        return "embedded_unavailable"
    if standalone is None:
        return "standalone_unavailable"
    if embedded[0] != standalone[0]:
        return "type_mismatch"
    return "same_value" if embedded == standalone else "different_value"


def _signal_states(event: dict[str, Any]) -> tuple[str, ...]:
    return tuple(
        _path_state(event, "details.formula." + field)
        for field in SIGNAL_FIELDS
    )


def summarize_raw_linked_mechanics(
    raw_records: Iterable[dict[str, Any]],
    log_records: Iterable[dict[str, Any]],
    *,
    expected_raw_rows: int,
    expected_log_rows: int,
    max_context_signatures_per_signal: int = MAX_CONTEXT_SIGNATURES_PER_SIGNAL,
) -> dict[str, Any]:
    """Join signal-specific event context through typed same-match log candidates."""
    for value, label in (
        (expected_raw_rows, "expected_raw_rows"),
        (expected_log_rows, "expected_log_rows"),
        (max_context_signatures_per_signal, "max_context_signatures_per_signal"),
    ):
        if not isinstance(value, int) or isinstance(value, bool) or value < (1 if label.startswith("max_") else 0):
            raise RawLinkedMechanicsError(label + " is invalid")

    raw_rows = 0
    raw_nested_items = 0
    raw_nested_objects = 0
    raw_items_without_valid_id = 0
    raw_items_without_valid_match_id = 0
    raw_candidate_occurrences = 0
    raw_candidate_pairs: dict[tuple[tuple[str, str], tuple[str, str]], Counter[tuple[Any, ...]]] = defaultdict(Counter)

    for row in raw_records:
        if not isinstance(row, dict) or not isinstance(row.get("d"), dict):
            raise RawLinkedMechanicsError("decoded raw row is not an object with object payload")
        raw_rows += 1
        data = row["d"]
        match_id = _match(data.get("matchId")) if "matchId" in data else None
        state = data.get("state") if isinstance(data.get("state"), dict) else None
        nested = state.get("new_logs") if isinstance(state, dict) else None
        if not isinstance(nested, list):
            continue
        for event in nested:
            raw_nested_items += 1
            if not isinstance(event, dict):
                continue
            raw_nested_objects += 1
            candidate_id = _ident(event.get("id")) if "id" in event else None
            if candidate_id is None:
                raw_items_without_valid_id += 1
                continue
            if match_id is None:
                raw_items_without_valid_match_id += 1
                continue
            pair = (match_id, candidate_id)
            states = _signal_states(event)
            # Keep typed actor/target/skill tokens transient for exact equality
            # checks after a unique candidate link is found. They never enter an
            # output signature or artifact; only fixed relation buckets are emitted.
            value_tokens = _context_value_tokens(event)
            signature = _context(event, embedded=True) + states + value_tokens
            raw_candidate_pairs[pair][signature] += 1
            raw_candidate_occurrences += 1

    if raw_rows != expected_raw_rows:
        raise RawLinkedMechanicsError("raw row denominator differs from the pinned count")

    candidate_pair_set = set(raw_candidate_pairs)
    log_rows = 0
    log_hits: Counter[tuple[tuple[str, str], tuple[str, str]]] = Counter()
    log_context_by_pair: dict[tuple[tuple[str, str], tuple[str, str]], tuple[str, ...]] = {}
    log_states_by_pair: dict[tuple[tuple[str, str], tuple[str, str]], tuple[str, ...]] = {}
    log_context_value_tokens_by_pair: dict[
        tuple[tuple[str, str], tuple[str, str]],
        tuple[
            tuple[str, str] | None, tuple[str, str] | None,
            tuple[str, str] | None, tuple[str, str] | None, tuple[str, str] | None,
        ],
    ] = {}

    for row in log_records:
        if not isinstance(row, dict) or not isinstance(row.get("d"), dict):
            raise RawLinkedMechanicsError("decoded logs row is not an object with object payload")
        log_rows += 1
        data = row["d"]
        match_id = _match(data.get("matchId")) if "matchId" in data else None
        log_id = _ident(data.get("logId")) if "logId" in data else None
        if match_id is None or log_id is None:
            continue
        pair = (match_id, log_id)
        if pair not in candidate_pair_set:
            continue
        log_hits[pair] += 1
        if log_hits[pair] == 1:
            log_context_by_pair[pair] = _context(data, embedded=False)
            log_states_by_pair[pair] = _signal_states(data)
            log_context_value_tokens_by_pair[pair] = _context_value_tokens(data)

    if log_rows != expected_log_rows:
        raise RawLinkedMechanicsError("logs row denominator differs from the pinned count")

    candidate_pairs_by_outcome: Counter[str] = Counter()
    event_occurrences_by_outcome: Counter[str] = Counter()
    linked_candidate_pairs = 0
    linked_event_occurrences = 0
    signal_state_pairs: dict[str, Counter[tuple[str, str]]] = {
        field: Counter() for field in SIGNAL_FIELDS
    }
    signal_raw_states: dict[str, Counter[str]] = {
        field: Counter() for field in SIGNAL_FIELDS
    }
    signal_log_states: dict[str, Counter[str]] = {
        field: Counter() for field in SIGNAL_FIELDS
    }
    signal_presence_patterns: dict[str, Counter[str]] = {
        field: Counter() for field in SIGNAL_FIELDS
    }
    signal_context_occurrences: dict[str, Counter[tuple[str, ...]]] = {
        field: Counter() for field in SIGNAL_FIELDS
    }
    signal_context_pair_memberships: dict[str, Counter[tuple[str, ...]]] = {
        field: Counter() for field in SIGNAL_FIELDS
    }
    signal_pairs_with_either_field: dict[str, set[tuple[tuple[str, str], tuple[str, str]]]] = {
        field: set() for field in SIGNAL_FIELDS
    }
    signal_key_relation_counts: dict[str, dict[str, Counter[str]]] = {
        field: {"actor": Counter(), "target": Counter()} for field in SIGNAL_FIELDS
    }
    skill_descriptor_relation_counts: dict[str, dict[str, Counter[str]]] = {
        field: {"name": Counter(), "id": Counter(), "cost": Counter()} for field in SIGNAL_FIELDS
    }

    for pair, raw_signatures in raw_candidate_pairs.items():
        hit_count = log_hits.get(pair, 0)
        outcome = (
            "no_log_row" if hit_count == 0 else
            "one_log_row" if hit_count == 1 else
            "ambiguous_multiple_log_rows"
        )
        candidate_pairs_by_outcome[outcome] += 1
        occurrence_count = sum(raw_signatures.values())
        event_occurrences_by_outcome[outcome] += occurrence_count
        if outcome != "one_log_row":
            continue

        linked_candidate_pairs += 1
        linked_event_occurrences += occurrence_count
        log_context = log_context_by_pair[pair]
        log_states = log_states_by_pair[pair]
        (
            standalone_actor_key, standalone_target_key,
            standalone_skill_name, standalone_skill_id, standalone_skill_cost,
        ) = log_context_value_tokens_by_pair[pair]
        pair_context_signatures: dict[str, set[tuple[str, ...]]] = {
            field: set() for field in SIGNAL_FIELDS
        }

        for combined_signature, count in raw_signatures.items():
            raw_context = combined_signature[:len(RAW_CONTEXT_FIELDS)]
            state_start = len(RAW_CONTEXT_FIELDS)
            raw_states = combined_signature[state_start:state_start + len(SIGNAL_FIELDS)]
            (
                embedded_actor_key, embedded_target_key,
                embedded_skill_name, embedded_skill_id, embedded_skill_cost,
            ) = combined_signature[-5:]
            actor_key_relation = _typed_value_relation(embedded_actor_key, standalone_actor_key)
            target_key_relation = _typed_value_relation(embedded_target_key, standalone_target_key)
            skill_name_relation = _typed_value_relation(embedded_skill_name, standalone_skill_name)
            skill_id_relation = _typed_value_relation(embedded_skill_id, standalone_skill_id)
            skill_cost_relation = _typed_value_relation(embedded_skill_cost, standalone_skill_cost)
            for index, field in enumerate(SIGNAL_FIELDS):
                raw_state = raw_states[index]
                log_state = log_states[index]
                signal_raw_states[field][raw_state] += count
                signal_log_states[field][log_state] += count
                signal_state_pairs[field][(raw_state, log_state)] += count

                raw_present = _signal_is_present(raw_state)
                log_present = _signal_is_present(log_state)
                if raw_present and log_present:
                    pattern = "both_present"
                elif raw_present:
                    pattern = "embedded_only"
                elif log_present:
                    pattern = "standalone_only"
                else:
                    pattern = "neither_present"
                signal_presence_patterns[field][pattern] += count

                if not raw_present and not log_present:
                    continue
                signal_key_relation_counts[field]["actor"][actor_key_relation] += count
                signal_key_relation_counts[field]["target"][target_key_relation] += count
                skill_descriptor_relation_counts[field]["name"][skill_name_relation] += count
                skill_descriptor_relation_counts[field]["id"][skill_id_relation] += count
                skill_descriptor_relation_counts[field]["cost"][skill_cost_relation] += count
                context_signature = raw_context + log_context + (
                    raw_state, log_state, actor_key_relation, target_key_relation,
                    skill_name_relation, skill_id_relation, skill_cost_relation,
                )
                signal_context_occurrences[field][context_signature] += count
                pair_context_signatures[field].add(context_signature)
                signal_pairs_with_either_field[field].add(pair)
                if len(signal_context_occurrences[field]) > max_context_signatures_per_signal:
                    raise RawLinkedMechanicsError(
                        "distinct signal-linked event context signatures exceed the safety limit"
                    )

        for field, signatures in pair_context_signatures.items():
            for signature in signatures:
                signal_context_pair_memberships[field][signature] += 1

    if sum(candidate_pairs_by_outcome.values()) != len(raw_candidate_pairs):
        raise RawLinkedMechanicsError("candidate-pair join outcomes do not reconcile")
    if sum(event_occurrences_by_outcome.values()) != raw_candidate_occurrences:
        raise RawLinkedMechanicsError("candidate event-occurrence join outcomes do not reconcile")
    if sum(event_occurrences_by_outcome.values()) != sum(
        signal_presence_patterns[SIGNAL_FIELDS[0]].values()
    ) + (
        event_occurrences_by_outcome["no_log_row"]
        + event_occurrences_by_outcome["ambiguous_multiple_log_rows"]
    ):
        # The first signal's pattern counts cover uniquely linked candidate
        # occurrences only; unmatched/ambiguous occurrences are excluded.
        raise RawLinkedMechanicsError("linked signal-state denominator does not reconcile")
    linked_from_outcomes = event_occurrences_by_outcome["one_log_row"]
    if linked_from_outcomes != linked_event_occurrences:
        raise RawLinkedMechanicsError("unique-link occurrence denominator does not reconcile")

    signals: dict[str, Any] = {}
    for field in SIGNAL_FIELDS:
        if sum(signal_raw_states[field].values()) != linked_event_occurrences:
            raise RawLinkedMechanicsError("embedded source-state counts do not reconcile for " + field)
        if sum(signal_log_states[field].values()) != linked_event_occurrences:
            raise RawLinkedMechanicsError("standalone source-state counts do not reconcile for " + field)
        if sum(signal_presence_patterns[field].values()) != linked_event_occurrences:
            raise RawLinkedMechanicsError("signal presence counts do not reconcile for " + field)
        expected_relation_occurrences = sum(
            signal_presence_patterns[field][pattern]
            for pattern in ("both_present", "embedded_only", "standalone_only")
        )
        for member in ("actor", "target"):
            if sum(signal_key_relation_counts[field][member].values()) != expected_relation_occurrences:
                raise RawLinkedMechanicsError(
                    "actor/target key relation counts do not reconcile for " + field
                )
        for descriptor in ("name", "id", "cost"):
            if sum(skill_descriptor_relation_counts[field][descriptor].values()) != expected_relation_occurrences:
                raise RawLinkedMechanicsError(
                    "skill descriptor value relation counts do not reconcile for " + field
                )
        signatures = []
        fields = RAW_CONTEXT_FIELDS + LOG_CONTEXT_FIELDS + (
            "embedded_signal_state", "standalone_signal_state",
            "actor_typed_value_relation", "target_typed_value_relation",
            "skill_name_value_relation", "skill_id_value_relation", "skill_cost_value_relation",
        )
        for key, count in sorted(signal_context_occurrences[field].items()):
            item = dict(zip(fields, key))
            item["embedded_event_occurrences"] = int(count)
            item["candidate_pair_signature_memberships"] = int(signal_context_pair_memberships[field][key])
            signatures.append(item)
        signals[field] = {
            "linked_candidate_pairs_total": linked_candidate_pairs,
            "linked_embedded_event_occurrences": linked_event_occurrences,
            "embedded_signal_source_state_counts": {
                key: int(value) for key, value in sorted(signal_raw_states[field].items())
            },
            "standalone_signal_source_state_counts_repeated_per_embedded_candidate_occurrence": {
                key: int(value) for key, value in sorted(signal_log_states[field].items())
            },
            "embedded_vs_standalone_source_state_pairs": [
                {
                    "embedded_state": pair[0],
                    "standalone_state": pair[1],
                    "embedded_event_occurrences": int(value),
                }
                for pair, value in sorted(signal_state_pairs[field].items())
            ],
            "signal_path_presence_pattern_counts": {
                key: int(signal_presence_patterns[field][key])
                for key in ("both_present", "embedded_only", "standalone_only", "neither_present")
            },
            "candidate_pairs_with_either_signal_path_present": len(signal_pairs_with_either_field[field]),
            "actor_target_typed_value_relation_counts": {
                member: {
                    bucket: int(signal_key_relation_counts[field][member][bucket])
                    for bucket in VALUE_RELATION_BUCKETS
                }
                for member in ("actor", "target")
            },
            "skill_descriptor_value_relation_counts": {
                descriptor: {
                    bucket: int(skill_descriptor_relation_counts[field][descriptor][bucket])
                    for bucket in VALUE_RELATION_BUCKETS
                }
                for descriptor in ("name", "id", "cost")
            },
            "context_signature_count": len(signatures),
            "context_signatures": signatures,
            "maximum_context_signatures": max_context_signatures_per_signal,
        }

    return {
        "schema": SCHEMA,
        "denominators": {
            "raw_snapshot_rows": raw_rows,
            "raw_nested_event_items": raw_nested_items,
            "raw_nested_event_objects": raw_nested_objects,
            "raw_nested_event_objects_with_valid_typed_same_match_candidate": raw_candidate_occurrences,
            "raw_nested_event_objects_without_valid_id": raw_items_without_valid_id,
            "raw_nested_event_objects_with_valid_id_but_without_valid_match_id": raw_items_without_valid_match_id,
            "distinct_typed_same_match_candidate_pairs": len(raw_candidate_pairs),
            "standalone_log_rows": log_rows,
            "candidate_pairs_by_join_outcome": {
                key: int(candidate_pairs_by_outcome[key]) for key in JOIN_OUTCOMES
            },
            "embedded_event_occurrences_by_join_outcome": {
                key: int(event_occurrences_by_outcome[key]) for key in JOIN_OUTCOMES
            },
            "uniquely_linked_candidate_pairs": linked_candidate_pairs,
            "uniquely_linked_embedded_event_occurrences": linked_event_occurrences,
        },
        "signal_fields": list(SIGNAL_FIELDS),
        "signals": signals,
        "safety_limits": {
            "maximum_context_signatures_per_signal": max_context_signatures_per_signal,
            "context_signature_limit_is_fail_closed": True,
        },
        "scope": {
            "join_key": "typed raw.d.matchId + raw.d.state.new_logs[].id == logs.d.matchId + logs.d.logId",
            "repeated_embedded_occurrences_can_share_one_candidate_pair": True,
            "candidate_link_proves_event_identity": False,
            "candidate_link_proves_chronology_or_turn_order": False,
            "raw_values_emitted": False,
            "match_actor_target_or_log_identifiers_emitted": False,
            "actor_target_keys_emitted": False,
            "actor_target_key_values_emitted": False,
            "actor_target_typed_value_relation_categories_emitted": True,
            "actor_target_typed_value_relation_establishes_identity": False,
            "skill_descriptor_values_emitted": False,
            "skill_descriptor_value_relation_categories_emitted": True,
            "skill_descriptor_relation_establishes_skill_identity_or_cost_semantics": False,
            "actor_target_names_emitted": False,
            "skill_names_or_ids_emitted": False,
            "timestamps_or_cursor_values_emitted": False,
            "formula_values_emitted": False,
            "semantic_or_rule_equivalence_inferred": False,
            "server_legality_or_permission_inferred": False,
            "path_presence_treats_null_or_malformed_leaf_as_present": True,
        },
        "limitations": [
            "A typed same-match candidate link from an embedded new_logs item to one logs.d.logId row is structural linkage, not authenticated event identity.",
            "Repeated embedded occurrences with the same candidate pair are each counted; the standalone source-state/context is repeated for each occurrence and is not an independent event count.",
            "A candidate pair with no standalone row or multiple standalone rows is counted in the denominator but excluded from all signal-context comparisons.",
            "Actor/target key values are compared transiently only for exact typed equality; output contains fixed relation categories and never emits key values or participant identity.",
            "Skill name, ID and cost descriptor values are compared transiently only for exact typed equality; output contains fixed relation categories and never emits skill names, IDs or cost values.",
            "A same-value actor/target key relation is serialized-value equality only; it is not authenticated account/person identity. Different values may be aliases or perspective-local keys.",
            "A same-value skill descriptor relation is serialized-value equality only; it does not establish canonical skill identity, token-cost semantics, readiness, legality or action permission.",
            "Actor/target key, side, skill-name and skill-ID outputs are source-state categories only; their values are never emitted and no participant or skill identity is inferred.",
            "Signal path presence means the JSON leaf exists after parent traversal; null and malformed leaf values count as present and remain distinct in the source-state counts.",
            "Same-candidate linkage does not establish chronology, cursor ordering, trigger causality, owner/recipient clocks, before/after transitions, formula parity or server rule semantics.",
        ],
    }


def build_report(artifact_dir: Path) -> dict[str, Any]:
    directory = Path(artifact_dir)
    manifest, manifest_digest = _read_manifest(directory)
    parquet_info = manifest.get("parquet")
    totals = manifest.get("totals", {}).get("family_counts") if isinstance(manifest.get("totals"), dict) else None
    if not isinstance(parquet_info, dict) or not isinstance(totals, dict):
        raise RawLinkedMechanicsError("pinned manifest is missing the Parquet family inventory")

    paths: dict[str, Path] = {}
    for family in ("raw", "logs"):
        filename, expected_rows, expected_sha = PARQUET[family]
        info = parquet_info.get(family)
        path = directory / filename
        if not isinstance(info, dict) or info.get("path") != filename or info.get("rows") != expected_rows:
            raise RawLinkedMechanicsError(f"{family} Parquet descriptor differs from its pinned identity")
        if info.get("sha256") != expected_sha or totals.get(family) != expected_rows:
            raise RawLinkedMechanicsError(f"{family} Parquet digest or family denominator differs from pinned identity")
        if not path.is_file() or sha256_file(path) != expected_sha:
            raise RawLinkedMechanicsError(f"{family} Parquet file is missing or differs from its pinned digest")
        paths[family] = path

    report = summarize_raw_linked_mechanics(
        _iter_parquet(paths["raw"], "raw", ROWS["raw"]),
        _iter_parquet(paths["logs"], "logs", ROWS["logs"]),
        expected_raw_rows=ROWS["raw"],
        expected_log_rows=ROWS["logs"],
    )
    report["source"] = {
        "workflow_run_id": 47816824681,
        "source_archive_sha256": manifest.get("archive", {}).get("sha256"),
        "manifest_sha256": manifest_digest,
        "raw_parquet_sha256": PARQUET["raw"][2],
        "logs_parquet_sha256": PARQUET["logs"][2],
        "analysis_code_sha256": sha256_file(Path(__file__)),
        "raw_rows": ROWS["raw"],
        "logs_rows": ROWS["logs"],
    }
    return report


def render_markdown(report: dict[str, Any]) -> str:
    source = report["source"]
    denominators = report["denominators"]
    lines = [
        "# Pinned raw-linked mechanics context",
        "",
        "Aggregate-only signal-context join from embedded raw events to standalone log rows by typed same-match candidate IDs.",
        "",
        f"- Source run: {source['workflow_run_id']}",
        f"- Source archive SHA-256: {source['source_archive_sha256']}",
        f"- Manifest SHA-256: {source['manifest_sha256']}",
        f"- Raw snapshots / nested event items: {denominators['raw_snapshot_rows']:,} / {denominators['raw_nested_event_items']:,}",
        f"- Candidate event occurrences: {denominators['raw_nested_event_objects_with_valid_typed_same_match_candidate']:,}",
        f"- Unique candidate links: {denominators['uniquely_linked_candidate_pairs']:,} pairs / {denominators['uniquely_linked_embedded_event_occurrences']:,} occurrences",
        "",
        "## Candidate-link outcomes",
        "",
        "| Outcome | Distinct candidate pairs | Embedded event occurrences |",
        "|---|---:|---:|",
    ]
    for outcome in JOIN_OUTCOMES:
        lines.append(
            f"| {outcome} | {denominators['candidate_pairs_by_join_outcome'][outcome]:,} | "
            f"{denominators['embedded_event_occurrences_by_join_outcome'][outcome]:,} |"
        )
    lines.extend([
        "",
        "## Signal-specific linked context",
        "",
        "| Signal path | Both present | Embedded only | Standalone only | Neither present | Candidate pairs with either | Context signatures |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ])
    for field in SIGNAL_FIELDS:
        item = report["signals"][field]
        patterns = item["signal_path_presence_pattern_counts"]
        lines.append(
            f"| {field} | {patterns['both_present']:,} | {patterns['embedded_only']:,} | "
            f"{patterns['standalone_only']:,} | {patterns['neither_present']:,} | "
            f"{item['candidate_pairs_with_either_signal_path_present']:,} | {item['context_signature_count']:,} |"
        )
    lines.extend(["", "## Highest-count signal-linked context signatures", ""])
    lines.extend([
        "Signatures contain only fixed event-kind, object-shape and source-state categories. "
        "A standalone row may be repeated when multiple embedded occurrences share one candidate pair.",
        "",
        "| Signal | Embedded kind | Embedded actor key state | Embedded target key state | Embedded skill name state | Standalone top kind | Standalone actor key state | Standalone target key state | Actor key relation | Target key relation | Skill name relation | Skill ID relation | Skill cost relation | Signal source states | Occurrences | Candidate-pair memberships |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---:|---:|",
    ])
    for field in SIGNAL_FIELDS:
        signatures = report["signals"][field]["context_signatures"]
        top = sorted(signatures, key=lambda row: (
            -row["embedded_event_occurrences"],
            row["embedded_event_kind"],
            row["standalone_top_level_kind"],
        ))[:6]
        for row in top:
            lines.append(
                f"| {field} | {row['embedded_event_kind']} | {row['embedded_actor_key_state']} | "
                f"{row['embedded_target_key_state']} | {row['embedded_skill_name_state']} | "
                f"{row['standalone_top_level_kind']} | {row['standalone_actor_key_state']} | "
                f"{row['standalone_target_key_state']} | {row['actor_typed_value_relation']} | "
                f"{row['target_typed_value_relation']} | {row['skill_name_value_relation']} | "
                f"{row['skill_id_value_relation']} | {row['skill_cost_value_relation']} | "
                f"{row['embedded_signal_state']} / "
                f"{row['standalone_signal_state']} | {row['embedded_event_occurrences']:,} | "
                f"{row['candidate_pair_signature_memberships']:,} |"
            )
    lines.extend(["", "## Skill descriptor value relations", ""])
    lines.extend([
        "These typed equality buckets compare transient `details.skill.name`, `details.skill.id` and `details.skill.cost` values across a unique candidate pair. No descriptor value is emitted and the relation is not skill identity or cost semantics.",
        "",
        "| Signal | Skill name relation counts | Skill ID relation counts | Skill cost relation counts |",
        "|---|---|---|---|",
    ])
    for field in SIGNAL_FIELDS:
        item = report["signals"][field]["skill_descriptor_value_relation_counts"]
        cells = []
        for descriptor in ("name", "id", "cost"):
            values = item[descriptor]
            cells.append(", ".join(
                f"{bucket}={values[bucket]:,}"
                for bucket in VALUE_RELATION_BUCKETS if values[bucket]
            ) or "none")
        lines.append(f"| {field} | {cells[0]} | {cells[1]} | {cells[2]} |")
    lines.extend(["", "## Interpretation limits", ""])
    lines.extend("- " + text for text in report["limitations"])
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", required=True, type=Path)
    parser.add_argument("--output-json", required=True, type=Path)
    parser.add_argument("--markdown", required=True, type=Path)
    args = parser.parse_args(argv)
    try:
        report = build_report(args.artifact_dir)
        args.output_json.parent.mkdir(parents=True, exist_ok=True)
        args.markdown.parent.mkdir(parents=True, exist_ok=True)
        args.output_json.write_text(json.dumps(report, sort_keys=True, indent=2) + "\n", encoding="utf-8")
        args.markdown.write_text(render_markdown(report), encoding="utf-8")
    except (RawLinkedMechanicsError, CursorLogLinkError, EventLinkedMechanicsError, OSError, KeyError, TypeError, ValueError) as error:
        print("RAW_LINKED_MECHANICS_FAILED: " + str(error), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
