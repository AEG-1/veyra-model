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
        SIGNAL_FIELDS as EVENT_SIGNAL_FIELDS,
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
        SIGNAL_FIELDS as EVENT_SIGNAL_FIELDS,
        EventLinkedMechanicsError,
        _path_state,
        _signal_is_present,
    )

COUNTER_SPLASH_FORMULA_FIELDS = (
    "balanced_damage_base",
    "counter_multiplier",
    "splash_damage_base",
    "splash_damage_input",
    "splash_ratio",
)
RAW_LINKED_SIGNAL_FIELDS = (*EVENT_SIGNAL_FIELDS, *COUNTER_SPLASH_FORMULA_FIELDS)

SCHEMA = "veyra.historical_pvp_raw_linked_mechanics.v6"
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
SIDE_RELATION_BUCKETS = (
    "same_side", "opposing_side", "missing_or_unknown", "invalid_or_mixed",
)
RAW_ACTOR_SIDE_INDEX = RAW_CONTEXT_FIELDS.index("embedded_actor_side")
RAW_TARGET_SIDE_INDEX = RAW_CONTEXT_FIELDS.index("embedded_target_side")
LOG_ACTOR_SIDE_INDEX = LOG_CONTEXT_FIELDS.index("standalone_actor_side")
LOG_TARGET_SIDE_INDEX = LOG_CONTEXT_FIELDS.index("standalone_target_side")


def _actor_target_side_relation(actor_side: str, target_side: str) -> str:
    """Classify same-row side labels without emitting or inferring identities."""
    supported = {"ally", "enemy"}
    if actor_side in supported and target_side in supported:
        return "same_side" if actor_side == target_side else "opposing_side"
    invalid = {"other_string", "malformed_type"}
    if actor_side in invalid or target_side in invalid:
        return "invalid_or_mixed"
    return "missing_or_unknown"

# Fixed aliases for the two skills whose action/recipient semantics remain
# disputed. Exact descriptor names are transient filters only.
FOCUSED_SKILL_TOKENS = {
    ("s", "Aegis Intervention"): "aegis_intervention",
    ("s", "Judgment Seal"): "judgment_seal",
}
FOCUSED_FORMULA_FIELDS = (
    "duration_full_turns", "duration_turns", "turns_left",
    "ready_owner_turn", "shield_duration_full_turns",
)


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
        for field in RAW_LINKED_SIGNAL_FIELDS
    )


def summarize_raw_linked_mechanics(
    raw_records: Iterable[dict[str, Any]],
    log_records: Iterable[dict[str, Any]],
    *,
    expected_raw_rows: int,
    expected_log_rows: int,
    max_context_signatures_per_signal: int = MAX_CONTEXT_SIGNATURES_PER_SIGNAL,
    canonical_skill_aliases: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Join signal-specific event context through typed same-match log candidates."""
    for value, label in (
        (expected_raw_rows, "expected_raw_rows"),
        (expected_log_rows, "expected_log_rows"),
        (max_context_signatures_per_signal, "max_context_signatures_per_signal"),
    ):
        if not isinstance(value, int) or isinstance(value, bool) or value < (1 if label.startswith("max_") else 0):
            raise RawLinkedMechanicsError(label + " is invalid")

    if canonical_skill_aliases is None:
        canonical_skill_aliases = {}
    if not isinstance(canonical_skill_aliases, dict):
        raise RawLinkedMechanicsError("canonical_skill_aliases must be a validated catalog-code map")
    used_aliases: set[str] = set()
    for name, alias in canonical_skill_aliases.items():
        if (not isinstance(name, str) or not name.strip()
                or not isinstance(alias, str)
                or not alias.startswith("catalog_skill_")
                or len(alias) != 17
                or not alias[14:].isdigit()
                or alias in used_aliases):
            raise RawLinkedMechanicsError("canonical_skill_aliases contains an invalid or duplicate catalog code")
        used_aliases.add(alias)

    def canonical_skill_bucket(token: tuple[str, str] | None) -> str:
        if token is None:
            return "unavailable"
        if token[0] != "s":
            return "non_string"
        return canonical_skill_aliases.get(token[1], "unrecognized_string")

    target_poison_field = "target_poisoned_before_exchange"
    target_poison_index = EVENT_SIGNAL_FIELDS.index(target_poison_field)
    target_poison_raw_state_counts: Counter[str] = Counter()
    target_poison_raw_canonical_skill_counts: Counter[str] = Counter()
    target_poison_raw_attack_occurrences = 0
    target_poison_raw_typed_candidate_occurrences = 0
    target_poison_raw_occurrences_without_valid_id = 0
    target_poison_raw_occurrences_without_valid_match_id = 0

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
            states = _signal_states(event)
            raw_context = _context(event, embedded=True)
            target_poison_state = states[target_poison_index]
            target_poison_event = raw_context[0] == "attack" and _signal_is_present(target_poison_state)
            if target_poison_event:
                target_poison_raw_attack_occurrences += 1
                target_poison_raw_state_counts[target_poison_state] += 1
                raw_tokens = _context_value_tokens(event)
                target_poison_raw_canonical_skill_counts[canonical_skill_bucket(raw_tokens[2])] += 1
            candidate_id = _ident(event.get("id")) if "id" in event else None
            if candidate_id is None:
                raw_items_without_valid_id += 1
                if target_poison_event:
                    target_poison_raw_occurrences_without_valid_id += 1
                continue
            if match_id is None:
                raw_items_without_valid_match_id += 1
                if target_poison_event:
                    target_poison_raw_occurrences_without_valid_match_id += 1
                continue
            if target_poison_event:
                target_poison_raw_typed_candidate_occurrences += 1
            pair = (match_id, candidate_id)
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
    focused_raw_pair_occurrences: dict[
        str, dict[tuple[tuple[str, str], tuple[str, str]], int]
    ] = {alias: {} for alias in FOCUSED_SKILL_TOKENS.values()}
    for pair, signatures in raw_candidate_pairs.items():
        for signature, count in signatures.items():
            alias = FOCUSED_SKILL_TOKENS.get(signature[-3])
            if alias is not None:
                focused_raw_pair_occurrences[alias][pair] = (
                    focused_raw_pair_occurrences[alias].get(pair, 0) + count
                )

    focused_standalone_rows: Counter[str] = Counter()
    focused_standalone_top_kinds: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_detail_kinds: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_actor_shapes: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_actor_key_states: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_actor_sides: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_target_shapes: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_target_key_states: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_target_sides: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_actor_target_side_relations: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_effect_shapes: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_target_hp_pairs: dict[str, Counter[tuple[str, str]]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_formula_states: dict[str, dict[str, Counter[str]]] = {
        alias: {field: Counter() for field in FOCUSED_FORMULA_FIELDS}
        for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_log_id_states: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }
    focused_standalone_turn_no_states: dict[str, Counter[str]] = {
        alias: Counter() for alias in FOCUSED_SKILL_TOKENS.values()
    }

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
        focus_name = None
        details = data.get("details") if isinstance(data.get("details"), dict) else None
        skill = details.get("skill") if isinstance(details, dict) else None
        skill_name = skill.get("name") if isinstance(skill, dict) else None
        if isinstance(skill_name, str):
            focus_name = FOCUSED_SKILL_TOKENS.get(("s", skill_name))
        if focus_name is not None:
            actor = details.get("actor") if isinstance(details.get("actor"), dict) else None
            target = details.get("target") if isinstance(details.get("target"), dict) else None
            focused_standalone_rows[focus_name] += 1
            focused_standalone_top_kinds[focus_name][_standalone_kind_bucket(data, "kind")] += 1
            focused_standalone_detail_kinds[focus_name][_standalone_kind_bucket(details, "kind")] += 1
            focused_standalone_actor_shapes[focus_name][_member_shape(details, "actor")] += 1
            focused_standalone_actor_key_states[focus_name][_path_state(details, "actor.key")] += 1
            focused_standalone_actor_sides[focus_name][_side_bucket(actor, "side")] += 1
            focused_standalone_target_shapes[focus_name][_member_shape(details, "target")] += 1
            focused_standalone_target_key_states[focus_name][_path_state(details, "target.key")] += 1
            actor_side = _side_bucket(actor, "side")
            target_side = _side_bucket(target, "side")
            focused_standalone_target_sides[focus_name][target_side] += 1
            focused_standalone_actor_target_side_relations[focus_name][
                _actor_target_side_relation(actor_side, target_side)
            ] += 1
            focused_standalone_effect_shapes[focus_name][_member_shape(details, "effect")] += 1
            hp_before_state = _path_state(data, "details.target.hp_before")
            hp_after_state = _path_state(data, "details.target.hp_after")
            focused_standalone_target_hp_pairs[focus_name][
                (hp_before_state, hp_after_state)
            ] += 1
            focused_standalone_log_id_states[focus_name][_path_state(data, "logId")] += 1
            focused_standalone_turn_no_states[focus_name][_path_state(data, "turnNo")] += 1
            for field in FOCUSED_FORMULA_FIELDS:
                focused_standalone_formula_states[focus_name][field][
                    _path_state(data, "details.formula." + field)
                ] += 1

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
        field: Counter() for field in RAW_LINKED_SIGNAL_FIELDS
    }
    signal_raw_states: dict[str, Counter[str]] = {
        field: Counter() for field in RAW_LINKED_SIGNAL_FIELDS
    }
    signal_log_states: dict[str, Counter[str]] = {
        field: Counter() for field in RAW_LINKED_SIGNAL_FIELDS
    }
    signal_presence_patterns: dict[str, Counter[str]] = {
        field: Counter() for field in RAW_LINKED_SIGNAL_FIELDS
    }
    signal_context_occurrences: dict[str, Counter[tuple[str, ...]]] = {
        field: Counter() for field in RAW_LINKED_SIGNAL_FIELDS
    }
    signal_context_pair_memberships: dict[str, Counter[tuple[str, ...]]] = {
        field: Counter() for field in RAW_LINKED_SIGNAL_FIELDS
    }
    signal_pairs_with_either_field: dict[str, set[tuple[tuple[str, str], tuple[str, str]]]] = {
        field: set() for field in RAW_LINKED_SIGNAL_FIELDS
    }
    signal_key_relation_counts: dict[str, dict[str, Counter[str]]] = {
        field: {"actor": Counter(), "target": Counter()} for field in RAW_LINKED_SIGNAL_FIELDS
    }
    skill_descriptor_relation_counts: dict[str, dict[str, Counter[str]]] = {
        field: {"name": Counter(), "id": Counter(), "cost": Counter()} for field in RAW_LINKED_SIGNAL_FIELDS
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
            field: set() for field in RAW_LINKED_SIGNAL_FIELDS
        }

        for combined_signature, count in raw_signatures.items():
            raw_context = combined_signature[:len(RAW_CONTEXT_FIELDS)]
            state_start = len(RAW_CONTEXT_FIELDS)
            raw_states = combined_signature[state_start:state_start + len(RAW_LINKED_SIGNAL_FIELDS)]
            (
                embedded_actor_key, embedded_target_key,
                embedded_skill_name, embedded_skill_id, embedded_skill_cost,
            ) = combined_signature[-5:]
            actor_key_relation = _typed_value_relation(embedded_actor_key, standalone_actor_key)
            target_key_relation = _typed_value_relation(embedded_target_key, standalone_target_key)
            skill_name_relation = _typed_value_relation(embedded_skill_name, standalone_skill_name)
            skill_id_relation = _typed_value_relation(embedded_skill_id, standalone_skill_id)
            skill_cost_relation = _typed_value_relation(embedded_skill_cost, standalone_skill_cost)
            for index, field in enumerate(RAW_LINKED_SIGNAL_FIELDS):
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
        signal_presence_patterns[RAW_LINKED_SIGNAL_FIELDS[0]].values()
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
    for field in RAW_LINKED_SIGNAL_FIELDS:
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
            "actor_key_value_relation", "target_key_value_relation",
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
            "actor_target_key_value_relation_counts": {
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

    focused_skill_evidence: dict[str, Any] = {}
    for alias, pair_occurrences in focused_raw_pair_occurrences.items():
        pair_outcomes: Counter[str] = Counter()
        occurrence_outcomes: Counter[str] = Counter()
        linked_pairs = 0
        linked_occurrences = 0
        linked_embedded_kinds: Counter[str] = Counter()
        linked_standalone_top_kinds: Counter[str] = Counter()
        linked_standalone_detail_kinds: Counter[str] = Counter()
        linked_actor_relations: Counter[str] = Counter()
        linked_target_relations: Counter[str] = Counter()
        linked_skill_name_relations: Counter[str] = Counter()
        linked_skill_id_relations: Counter[str] = Counter()
        linked_skill_cost_relations: Counter[str] = Counter()
        linked_embedded_actor_target_side_relations: Counter[str] = Counter()
        linked_standalone_actor_target_side_relations: Counter[str] = Counter()
        linked_actor_target_side_relation_pairs: Counter[tuple[str, str]] = Counter()

        for pair, occurrence_count in pair_occurrences.items():
            hit_count = log_hits.get(pair, 0)
            outcome = (
                "no_log_row" if hit_count == 0 else
                "one_log_row" if hit_count == 1 else
                "ambiguous_multiple_log_rows"
            )
            pair_outcomes[outcome] += 1
            occurrence_outcomes[outcome] += occurrence_count
            if outcome != "one_log_row":
                continue

            linked_pairs += 1
            linked_occurrences += occurrence_count
            log_context = log_context_by_pair[pair]
            (
                standalone_actor_key, standalone_target_key,
                standalone_skill_name, standalone_skill_id, standalone_skill_cost,
            ) = log_context_value_tokens_by_pair[pair]

            for signature, count in raw_candidate_pairs[pair].items():
                if FOCUSED_SKILL_TOKENS.get(signature[-3]) != alias:
                    continue
                raw_context = signature[:len(RAW_CONTEXT_FIELDS)]
                embedded_side_relation = _actor_target_side_relation(
                    raw_context[RAW_ACTOR_SIDE_INDEX],
                    raw_context[RAW_TARGET_SIDE_INDEX],
                )
                standalone_side_relation = _actor_target_side_relation(
                    log_context[LOG_ACTOR_SIDE_INDEX],
                    log_context[LOG_TARGET_SIDE_INDEX],
                )
                linked_embedded_actor_target_side_relations[embedded_side_relation] += count
                linked_standalone_actor_target_side_relations[standalone_side_relation] += count
                linked_actor_target_side_relation_pairs[
                    (embedded_side_relation, standalone_side_relation)
                ] += count
                (
                    embedded_actor_key, embedded_target_key,
                    embedded_skill_name, embedded_skill_id, embedded_skill_cost,
                ) = signature[-5:]
                linked_embedded_kinds[raw_context[0]] += count
                linked_standalone_top_kinds[log_context[0]] += count
                linked_standalone_detail_kinds[log_context[1]] += count
                linked_actor_relations[
                    _typed_value_relation(embedded_actor_key, standalone_actor_key)
                ] += count
                linked_target_relations[
                    _typed_value_relation(embedded_target_key, standalone_target_key)
                ] += count
                linked_skill_name_relations[
                    _typed_value_relation(embedded_skill_name, standalone_skill_name)
                ] += count
                linked_skill_id_relations[
                    _typed_value_relation(embedded_skill_id, standalone_skill_id)
                ] += count
                linked_skill_cost_relations[
                    _typed_value_relation(embedded_skill_cost, standalone_skill_cost)
                ] += count

        standalone_hp_positive_to_zero = sum(
            count for (before_state, after_state), count
            in focused_standalone_target_hp_pairs[alias].items()
            if before_state == "number_positive" and after_state == "number_zero"
        )
        focused_skill_evidence[alias] = {
            "standalone_log_rows": int(focused_standalone_rows[alias]),
            "standalone_top_level_kind_counts": {
                key: int(value) for key, value in sorted(focused_standalone_top_kinds[alias].items())
            },
            "standalone_details_kind_counts": {
                key: int(value) for key, value in sorted(focused_standalone_detail_kinds[alias].items())
            },
            "standalone_actor_object_shape_counts": {
                key: int(value) for key, value in sorted(focused_standalone_actor_shapes[alias].items())
            },
            "standalone_actor_key_state_counts": {
                key: int(value) for key, value in sorted(focused_standalone_actor_key_states[alias].items())
            },
            "standalone_actor_side_counts": {
                key: int(value) for key, value in sorted(focused_standalone_actor_sides[alias].items())
            },
            "standalone_target_object_shape_counts": {
                key: int(value) for key, value in sorted(focused_standalone_target_shapes[alias].items())
            },
            "standalone_target_key_state_counts": {
                key: int(value) for key, value in sorted(focused_standalone_target_key_states[alias].items())
            },
            "standalone_target_side_counts": {
                key: int(value) for key, value in sorted(focused_standalone_target_sides[alias].items())
            },
            "standalone_actor_target_side_relation_counts": {
                key: int(focused_standalone_actor_target_side_relations[alias][key])
                for key in SIDE_RELATION_BUCKETS
            },
            "standalone_effect_object_shape_counts": {
                key: int(value) for key, value in sorted(focused_standalone_effect_shapes[alias].items())
            },
            "standalone_target_hp_before_after_state_pairs": [
                {
                    "before_state": before_state,
                    "after_state": after_state,
                    "rows": int(count),
                }
                for (before_state, after_state), count in sorted(
                    focused_standalone_target_hp_pairs[alias].items()
                )
            ],
            "standalone_target_hp_positive_to_zero_rows": int(standalone_hp_positive_to_zero),
            "standalone_log_id_source_state_counts": {
                key: int(value) for key, value in sorted(focused_standalone_log_id_states[alias].items())
            },
            "standalone_turn_no_source_state_counts": {
                key: int(value) for key, value in sorted(focused_standalone_turn_no_states[alias].items())
            },
            "standalone_formula_source_state_counts": {
                field: {
                    key: int(value)
                    for key, value in sorted(focused_standalone_formula_states[alias][field].items())
                }
                for field in FOCUSED_FORMULA_FIELDS
            },
            "embedded_event_occurrences_with_valid_candidate": int(sum(pair_occurrences.values())),
            "embedded_candidate_pairs": int(len(pair_occurrences)),
            "embedded_candidate_pairs_by_join_outcome": {
                key: int(pair_outcomes[key]) for key in JOIN_OUTCOMES
            },
            "embedded_event_occurrences_by_join_outcome": {
                key: int(occurrence_outcomes[key]) for key in JOIN_OUTCOMES
            },
            "uniquely_linked_candidate_pairs": int(linked_pairs),
            "uniquely_linked_embedded_event_occurrences": int(linked_occurrences),
            "linked_embedded_event_kind_counts": {
                key: int(value) for key, value in sorted(linked_embedded_kinds.items())
            },
            "linked_standalone_top_level_kind_counts": {
                key: int(value) for key, value in sorted(linked_standalone_top_kinds.items())
            },
            "linked_standalone_details_kind_counts": {
                key: int(value) for key, value in sorted(linked_standalone_detail_kinds.items())
            },
            "linked_actor_key_value_relation_counts": {
                key: int(linked_actor_relations[key]) for key in VALUE_RELATION_BUCKETS
            },
            "linked_target_key_value_relation_counts": {
                key: int(linked_target_relations[key]) for key in VALUE_RELATION_BUCKETS
            },
            "linked_skill_name_value_relation_counts": {
                key: int(linked_skill_name_relations[key]) for key in VALUE_RELATION_BUCKETS
            },
            "linked_skill_id_value_relation_counts": {
                key: int(linked_skill_id_relations[key]) for key in VALUE_RELATION_BUCKETS
            },
            "linked_skill_cost_value_relation_counts": {
                key: int(linked_skill_cost_relations[key]) for key in VALUE_RELATION_BUCKETS
            },
            "linked_embedded_actor_target_side_relation_counts": {
                key: int(linked_embedded_actor_target_side_relations[key])
                for key in SIDE_RELATION_BUCKETS
            },
            "linked_standalone_actor_target_side_relation_counts": {
                key: int(linked_standalone_actor_target_side_relations[key])
                for key in SIDE_RELATION_BUCKETS
            },
            "linked_actor_target_side_relation_pairs": [
                {
                    "embedded_relation": pair[0],
                    "standalone_relation": pair[1],
                    "embedded_event_occurrences": int(count),
                }
                for pair, count in sorted(linked_actor_target_side_relation_pairs.items())
            ],
        }

        # Exact-name filters have one full-data denominator: every standalone
        # log row for that skill, independent of the raw embedded candidate join.
        if sum(focused_standalone_top_kinds[alias].values()) != focused_standalone_rows[alias]:
            raise RawLinkedMechanicsError("focused skill top-level kinds do not reconcile for " + alias)
        if sum(focused_standalone_detail_kinds[alias].values()) != focused_standalone_rows[alias]:
            raise RawLinkedMechanicsError("focused skill detail kinds do not reconcile for " + alias)
        if sum(focused_standalone_target_hp_pairs[alias].values()) != focused_standalone_rows[alias]:
            raise RawLinkedMechanicsError("focused skill target HP pairs do not reconcile for " + alias)
        if sum(focused_standalone_actor_target_side_relations[alias].values()) != focused_standalone_rows[alias]:
            raise RawLinkedMechanicsError("focused skill standalone actor/target side relations do not reconcile for " + alias)
        if sum(pair_outcomes.values()) != len(pair_occurrences):
            raise RawLinkedMechanicsError("focused skill candidate-pair outcomes do not reconcile for " + alias)
        if sum(occurrence_outcomes.values()) != sum(pair_occurrences.values()):
            raise RawLinkedMechanicsError("focused skill event-occurrence outcomes do not reconcile for " + alias)
        if linked_occurrences != occurrence_outcomes["one_log_row"]:
            raise RawLinkedMechanicsError("focused skill unique-link occurrences do not reconcile for " + alias)
        if sum(linked_actor_relations.values()) != linked_occurrences:
            raise RawLinkedMechanicsError("focused skill actor relations do not reconcile for " + alias)
        if sum(linked_target_relations.values()) != linked_occurrences:
            raise RawLinkedMechanicsError("focused skill target relations do not reconcile for " + alias)
        if sum(linked_skill_name_relations.values()) != linked_occurrences:
            raise RawLinkedMechanicsError("focused skill name relations do not reconcile for " + alias)
        if sum(linked_skill_id_relations.values()) != linked_occurrences:
            raise RawLinkedMechanicsError("focused skill ID relations do not reconcile for " + alias)
        if sum(linked_skill_cost_relations.values()) != linked_occurrences:
            raise RawLinkedMechanicsError("focused skill cost relations do not reconcile for " + alias)
        if sum(linked_embedded_actor_target_side_relations.values()) != linked_occurrences:
            raise RawLinkedMechanicsError("focused skill linked embedded side relations do not reconcile for " + alias)
        if sum(linked_standalone_actor_target_side_relations.values()) != linked_occurrences:
            raise RawLinkedMechanicsError("focused skill linked standalone side relations do not reconcile for " + alias)
        if sum(linked_actor_target_side_relation_pairs.values()) != linked_occurrences:
            raise RawLinkedMechanicsError("focused skill linked side relation pairs do not reconcile for " + alias)

    # Join attack events carrying target_poisoned_before_exchange to exactly
    # one standalone row using the existing typed same-match candidate pair.
    # Canonical skill names are emitted only from the explicit skill-book
    # allowlist; arbitrary source names and all IDs/values remain transient.
    poison_candidate_pairs_by_outcome: Counter[str] = Counter()
    poison_occurrences_by_outcome: Counter[str] = Counter()
    poison_linked_raw_states: Counter[str] = Counter()
    poison_linked_log_states: Counter[str] = Counter()
    poison_linked_state_pairs: Counter[tuple[str, str]] = Counter()
    poison_embedded_skill_names: Counter[str] = Counter()
    poison_standalone_skill_names: Counter[str] = Counter()
    poison_actor_relations: Counter[str] = Counter()
    poison_target_relations: Counter[str] = Counter()
    poison_skill_name_relations: Counter[str] = Counter()
    poison_skill_id_relations: Counter[str] = Counter()
    poison_skill_cost_relations: Counter[str] = Counter()
    poison_embedded_side_relations: Counter[str] = Counter()
    poison_standalone_side_relations: Counter[str] = Counter()
    poison_context_signatures: Counter[tuple[str, ...]] = Counter()
    poison_linked_pairs = 0
    poison_linked_occurrences = 0

    for pair, raw_signatures in raw_candidate_pairs.items():
        matching_signatures = []
        for signature, count in raw_signatures.items():
            raw_context = signature[:len(RAW_CONTEXT_FIELDS)]
            raw_states = signature[len(RAW_CONTEXT_FIELDS):len(RAW_CONTEXT_FIELDS) + len(RAW_LINKED_SIGNAL_FIELDS)]
            raw_state = raw_states[target_poison_index]
            if raw_context[0] == "attack" and _signal_is_present(raw_state):
                matching_signatures.append((signature, count, raw_context, raw_state))
        if not matching_signatures:
            continue

        hit_count = log_hits.get(pair, 0)
        outcome = (
            "no_log_row" if hit_count == 0 else
            "one_log_row" if hit_count == 1 else
            "ambiguous_multiple_log_rows"
        )
        poison_candidate_pairs_by_outcome[outcome] += 1
        occurrence_count = sum(count for _, count, _, _ in matching_signatures)
        poison_occurrences_by_outcome[outcome] += occurrence_count
        if outcome != "one_log_row":
            continue

        poison_linked_pairs += 1
        poison_linked_occurrences += occurrence_count
        log_context = log_context_by_pair[pair]
        log_state = log_states_by_pair[pair][target_poison_index]
        (
            standalone_actor_key, standalone_target_key,
            standalone_skill_name, standalone_skill_id, standalone_skill_cost,
        ) = log_context_value_tokens_by_pair[pair]
        for signature, count, raw_context, raw_state in matching_signatures:
            (
                embedded_actor_key, embedded_target_key,
                embedded_skill_name, embedded_skill_id, embedded_skill_cost,
            ) = signature[-5:]
            embedded_name_bucket = canonical_skill_bucket(embedded_skill_name)
            standalone_name_bucket = canonical_skill_bucket(standalone_skill_name)
            actor_relation = _typed_value_relation(embedded_actor_key, standalone_actor_key)
            target_relation = _typed_value_relation(embedded_target_key, standalone_target_key)
            skill_name_relation = _typed_value_relation(embedded_skill_name, standalone_skill_name)
            skill_id_relation = _typed_value_relation(embedded_skill_id, standalone_skill_id)
            skill_cost_relation = _typed_value_relation(embedded_skill_cost, standalone_skill_cost)
            embedded_side_relation = _actor_target_side_relation(
                raw_context[RAW_ACTOR_SIDE_INDEX], raw_context[RAW_TARGET_SIDE_INDEX]
            )
            standalone_side_relation = _actor_target_side_relation(
                log_context[LOG_ACTOR_SIDE_INDEX], log_context[LOG_TARGET_SIDE_INDEX]
            )

            poison_linked_raw_states[raw_state] += count
            poison_linked_log_states[log_state] += count
            poison_linked_state_pairs[(raw_state, log_state)] += count
            poison_embedded_skill_names[embedded_name_bucket] += count
            poison_standalone_skill_names[standalone_name_bucket] += count
            poison_actor_relations[actor_relation] += count
            poison_target_relations[target_relation] += count
            poison_skill_name_relations[skill_name_relation] += count
            poison_skill_id_relations[skill_id_relation] += count
            poison_skill_cost_relations[skill_cost_relation] += count
            poison_embedded_side_relations[embedded_side_relation] += count
            poison_standalone_side_relations[standalone_side_relation] += count

            poison_signature = (
                raw_state,
                log_state,
                embedded_name_bucket,
                standalone_name_bucket,
                raw_context[RAW_ACTOR_SIDE_INDEX],
                raw_context[RAW_TARGET_SIDE_INDEX],
                log_context[LOG_ACTOR_SIDE_INDEX],
                log_context[LOG_TARGET_SIDE_INDEX],
                actor_relation,
                target_relation,
                skill_name_relation,
                skill_id_relation,
                skill_cost_relation,
                embedded_side_relation,
                standalone_side_relation,
            )
            poison_context_signatures[poison_signature] += count
            if len(poison_context_signatures) > max_context_signatures_per_signal:
                raise RawLinkedMechanicsError(
                    "target-poisoned attack context signatures exceed the safety limit"
                )

    def poison_relation_counts(counter: Counter[str]) -> dict[str, int]:
        return {key: int(counter[key]) for key in VALUE_RELATION_BUCKETS}

    poison_signature_fields = (
        "embedded_signal_state", "standalone_signal_state",
        "embedded_canonical_skill_code", "standalone_canonical_skill_code",
        "embedded_actor_side", "embedded_target_side",
        "standalone_actor_side", "standalone_target_side",
        "actor_key_relation", "target_key_relation",
        "skill_name_relation", "skill_id_relation", "skill_cost_relation",
        "embedded_actor_target_side_relation", "standalone_actor_target_side_relation",
    )
    poison_signatures = []
    for key, count in sorted(poison_context_signatures.items()):
        item = dict(zip(poison_signature_fields, key))
        item["embedded_event_occurrences"] = int(count)
        poison_signatures.append(item)
    if sum(target_poison_raw_state_counts.values()) != target_poison_raw_attack_occurrences:
        raise RawLinkedMechanicsError("target-poisoned raw signal states do not reconcile")
    if sum(target_poison_raw_canonical_skill_counts.values()) != target_poison_raw_attack_occurrences:
        raise RawLinkedMechanicsError("target-poisoned raw canonical skill buckets do not reconcile")
    if target_poison_raw_attack_occurrences != (
        target_poison_raw_typed_candidate_occurrences
        + target_poison_raw_occurrences_without_valid_id
        + target_poison_raw_occurrences_without_valid_match_id
    ):
        raise RawLinkedMechanicsError("target-poisoned raw candidate identity outcomes do not reconcile")
    if sum(poison_candidate_pairs_by_outcome.values()) == 0 and poison_linked_pairs:
        raise RawLinkedMechanicsError("target-poisoned linked pairs lack candidate outcomes")
    if sum(poison_occurrences_by_outcome.values()) != target_poison_raw_typed_candidate_occurrences:
        raise RawLinkedMechanicsError("target-poisoned candidate event occurrences do not reconcile")
    if poison_linked_pairs != poison_candidate_pairs_by_outcome["one_log_row"]:
        raise RawLinkedMechanicsError("target-poisoned unique candidate pairs do not reconcile")
    if poison_linked_occurrences != poison_occurrences_by_outcome["one_log_row"]:
        raise RawLinkedMechanicsError("target-poisoned unique linked occurrences do not reconcile")
    linked_relation_counters = (
        poison_linked_raw_states, poison_linked_log_states,
        poison_embedded_skill_names, poison_standalone_skill_names,
        poison_actor_relations, poison_target_relations,
        poison_skill_name_relations, poison_skill_id_relations,
        poison_skill_cost_relations, poison_embedded_side_relations,
        poison_standalone_side_relations, poison_context_signatures,
    )
    if any(sum(counter.values()) != poison_linked_occurrences
           for counter in linked_relation_counters):
        raise RawLinkedMechanicsError("target-poisoned linked context counts do not reconcile")

    target_poisoned_attack_context = {
        "signal_path": "details.formula.target_poisoned_before_exchange",
        "canonical_skill_code_scheme": "sorted_skill_book_names_catalog_skill_NNN",
        "canonical_skill_code_count": len(used_aliases),
        "embedded_event_kind_filter": "attack",
        "raw_attack_event_occurrences_with_signal": target_poison_raw_attack_occurrences,
        "raw_attack_event_occurrences_with_valid_typed_same_match_candidate": target_poison_raw_typed_candidate_occurrences,
        "raw_signal_source_state_counts": {
            key: int(value) for key, value in sorted(target_poison_raw_state_counts.items())
        },
        "raw_canonical_skill_code_counts": {
            key: int(value) for key, value in sorted(target_poison_raw_canonical_skill_counts.items())
        },
        "raw_signal_occurrences_without_valid_event_id": target_poison_raw_occurrences_without_valid_id,
        "raw_signal_occurrences_without_valid_match_id": target_poison_raw_occurrences_without_valid_match_id,
        "candidate_pairs_by_join_outcome": {
            key: int(poison_candidate_pairs_by_outcome[key]) for key in JOIN_OUTCOMES
        },
        "embedded_event_occurrences_by_join_outcome": {
            key: int(poison_occurrences_by_outcome[key]) for key in JOIN_OUTCOMES
        },
        "uniquely_linked_candidate_pairs": poison_linked_pairs,
        "uniquely_linked_embedded_event_occurrences": poison_linked_occurrences,
        "uniquely_linked_embedded_signal_state_counts": {
            key: int(value) for key, value in sorted(poison_linked_raw_states.items())
        },
        "uniquely_linked_standalone_signal_state_counts_repeated_per_embedded_occurrence": {
            key: int(value) for key, value in sorted(poison_linked_log_states.items())
        },
        "uniquely_linked_embedded_vs_standalone_signal_state_pairs": [
            {
                "embedded_state": pair[0],
                "standalone_state": pair[1],
                "embedded_event_occurrences": int(value),
            }
            for pair, value in sorted(poison_linked_state_pairs.items())
        ],
        "uniquely_linked_embedded_canonical_skill_code_counts": {
            key: int(value) for key, value in sorted(poison_embedded_skill_names.items())
        },
        "uniquely_linked_standalone_canonical_skill_code_counts": {
            key: int(value) for key, value in sorted(poison_standalone_skill_names.items())
        },
        "actor_key_value_relation_counts": poison_relation_counts(poison_actor_relations),
        "target_key_value_relation_counts": poison_relation_counts(poison_target_relations),
        "skill_name_value_relation_counts": poison_relation_counts(poison_skill_name_relations),
        "skill_id_value_relation_counts": poison_relation_counts(poison_skill_id_relations),
        "skill_cost_value_relation_counts": poison_relation_counts(poison_skill_cost_relations),
        "embedded_actor_target_side_relation_counts": {
            key: int(value) for key, value in sorted(poison_embedded_side_relations.items())
        },
        "standalone_actor_target_side_relation_counts": {
            key: int(value) for key, value in sorted(poison_standalone_side_relations.items())
        },
        "context_signature_count": len(poison_signatures),
        "context_signatures": poison_signatures,
        "maximum_context_signatures": max_context_signatures_per_signal,
    }

    counter_splash_join_denominators = {
        "raw_snapshot_rows": raw_rows,
        "raw_nested_event_objects": raw_nested_objects,
        "raw_nested_event_objects_with_valid_typed_same_match_candidate": raw_candidate_occurrences,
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
    }
    counter_splash_formula_context = {
        "signal_fields": list(COUNTER_SPLASH_FORMULA_FIELDS),
        "shared_typed_join_denominators": counter_splash_join_denominators,
        "per_signal": {
            field: {
                "linked_candidate_pairs_total": signals[field]["linked_candidate_pairs_total"],
                "linked_embedded_event_occurrences": signals[field]["linked_embedded_event_occurrences"],
                "candidate_pairs_with_either_signal_path_present": (
                    signals[field]["candidate_pairs_with_either_signal_path_present"]
                ),
                "signal_path_presence_pattern_counts": (
                    signals[field]["signal_path_presence_pattern_counts"]
                ),
                "embedded_vs_standalone_source_state_pairs": (
                    signals[field]["embedded_vs_standalone_source_state_pairs"]
                ),
                "context_signature_count": signals[field]["context_signature_count"],
                "context_signatures": signals[field]["context_signatures"],
                "maximum_context_signatures": signals[field]["maximum_context_signatures"],
            }
            for field in COUNTER_SPLASH_FORMULA_FIELDS
        },
        "formula_values_emitted": False,
        "candidate_link_proves_event_identity": False,
        "candidate_link_proves_chronology_or_turn_order": False,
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
        "signal_fields": list(RAW_LINKED_SIGNAL_FIELDS),
        "signal_domains": {
            "event_linked_mechanics": list(EVENT_SIGNAL_FIELDS),
            "counter_splash_formula_fields": list(COUNTER_SPLASH_FORMULA_FIELDS),
        },
        "signals": signals,
        "counter_splash_formula_context": counter_splash_formula_context,
        "focused_skill_evidence": {
            "filter_field": "details.skill.name",
            "filter_names_from_skill_book": True,
            "focused_formula_fields": list(FOCUSED_FORMULA_FIELDS),
            "by_skill_alias": focused_skill_evidence,
        },
        "target_poisoned_attack_context": target_poisoned_attack_context,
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
            "actor_target_key_value_relation_categories_emitted": True,
            "actor_target_key_value_relation_establishes_identity": False,
            "focused_actor_target_side_relation_categories_emitted": True,
            "focused_actor_target_side_relation_establishes_actor_identity_or_target_authorization": False,
            "skill_descriptor_values_emitted": False,
            "skill_descriptor_value_relation_categories_emitted": True,
            "skill_descriptor_relation_establishes_skill_identity_or_cost_semantics": False,
            "actor_target_names_emitted": False,
            "skill_names_or_ids_emitted": False,
            "target_poisoned_canonical_skill_codes_from_allowlist_emitted": True,
            "target_poisoned_raw_skill_names_emitted": False,
            "canonical_skill_names_emitted": False,
            "noncanonical_skill_names_emitted": False,
            "skill_ids_emitted": False,
            "skill_cost_values_emitted": False,
            "target_poisoned_context_is_structural_only": True,
            "focused_skill_names_emitted": False,
            "focused_skill_ids_emitted": False,
            "focused_skill_filter_is_exact_name_only": True,
            "timestamps_or_cursor_values_emitted": False,
            "formula_values_emitted": False,
            "counter_splash_formula_fields_emitted_as_fixed_signal_categories": True,
            "counter_splash_formula_values_emitted": False,
            "counter_splash_same_match_candidate_link_establishes_event_identity": False,
            "semantic_or_rule_equivalence_inferred": False,
            "server_legality_or_permission_inferred": False,
            "path_presence_treats_null_or_malformed_leaf_as_present": True,
        },
        "limitations": [
            "A typed same-match candidate link from an embedded new_logs item to one logs.d.logId row is structural linkage, not authenticated event identity.",
            "Repeated embedded occurrences with the same candidate pair are each counted; the standalone source-state/context is repeated for each occurrence and is not an independent event count.",
            "A candidate pair with no standalone row or multiple standalone rows is counted in the denominator but excluded from all signal-context comparisons.",
            "The five counter/splash formula leaves form a separate signal domain using the same typed match/log candidate join, shared join-outcome denominators and per-field uniquely linked source-state/context counts.",
            "Counter/splash formula source-state and descriptor relations do not establish Mirror Aegis, Fireball, Astral or any other action identity, trigger causality, arithmetic, helper invocation or formula parity.",
            "Actor/target key values are compared transiently only for exact typed equality; output contains fixed relation categories and never emits key values or participant identity.",
            "Skill name, ID and cost descriptor values are compared transiently only for exact typed equality; relation outputs contain fixed categories. The target-poisoned section emits only stable catalog_skill_NNN codes derived from the exact pinned skill-book catalog; names, unlisted values, skill IDs and cost values are never emitted.",
            "A same-value actor/target key relation is serialized-value equality only; it is not authenticated account/person identity. Different values may be aliases or perspective-local keys.",
            "A same-value skill descriptor relation is serialized-value equality only; it does not establish canonical skill identity, token-cost semantics, readiness, legality or action permission.",
            "Actor/target key, side, skill-name and skill-ID outputs are source-state categories only; their values are never emitted and no participant or skill identity is inferred.",
            "Signal path presence means the JSON leaf exists after parent traversal; null and malformed leaf values count as present and remain distinct in the source-state counts.",
            "Same-candidate linkage does not establish chronology, cursor ordering, trigger causality, owner/recipient clocks, before/after transitions, formula parity or server rule semantics.",
            "Focused skill evidence filters exact names from data/skill_book.json and emits only fixed aliases, event/source-state categories and aggregate counts.",
            "Focused actor/target side relations compare same-row ally/enemy labels only; missing/unknown and invalid/mixed states remain explicit, and no side relation establishes authenticated actor identity or target authorization.",
            "Raw embedded actor/target side relations and standalone log actor/target side relations are reported separately for structurally linked occurrences; candidate linkage does not prove they are the same event.",
            "Focused skill target HP positive-to-zero co-occurrence is same-row evidence only; it does not identify a kill cause, actor authority, applier, protected recipient or effect lifecycle.",
            "A missing target object/key in a focused skill row is not repaired from the match roster or page effects; no recipient is inferred.",
            "The target_poisoned_before_exchange extension filters embedded attack rows by source-path presence and compares only uniquely linked typed same-match candidates. It does not establish that the flag was sampled before damage, that it caused a proc, or that the actor was the controlled viewer.",
            "Target-poisoned context emits canonical skill names only when the exact transient embedded/standalone skill name is allowlisted by data/skill_book.json; all other names collapse to fixed buckets and are never emitted.",
            "A canonical skill-name co-occurrence with target_poisoned_before_exchange is not current-viewer inventory, action legality, proc probability, trigger causality, or server acceptance.",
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

    skill_book_path = Path(__file__).resolve().parents[2] / "data" / "skill_book.json"
    if not skill_book_path.is_file():
        raise RawLinkedMechanicsError("canonical skill book is missing")
    try:
        skill_book = json.loads(skill_book_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RawLinkedMechanicsError("canonical skill book could not be decoded") from error
    canonical_skills = skill_book.get("skills") if isinstance(skill_book, dict) else None
    if (not isinstance(canonical_skills, dict) or not canonical_skills
            or any(not isinstance(name, str) or not name.strip() for name in canonical_skills)):
        raise RawLinkedMechanicsError("canonical skill book has no valid named skill catalog")
    canonical_skill_aliases = {
        name: f"catalog_skill_{index:03d}"
        for index, name in enumerate(sorted(canonical_skills), start=1)
    }

    report = summarize_raw_linked_mechanics(
        _iter_parquet(paths["raw"], "raw", ROWS["raw"]),
        _iter_parquet(paths["logs"], "logs", ROWS["logs"]),
        expected_raw_rows=ROWS["raw"],
        expected_log_rows=ROWS["logs"],
        canonical_skill_aliases=canonical_skill_aliases,
    )
    report["source"] = {
        "workflow_run_id": 47816824681,
        "skill_book_sha256": sha256_file(skill_book_path),
        "canonical_skill_count": len(canonical_skills),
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
        f"- Canonical skill catalog: {source.get('canonical_skill_count', 0):,} entries; SHA-256: {source.get('skill_book_sha256', 'not supplied')}",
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
    for field in RAW_LINKED_SIGNAL_FIELDS:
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
    for field in RAW_LINKED_SIGNAL_FIELDS:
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
                f"{row['standalone_target_key_state']} | {row['actor_key_value_relation']} | "
                f"{row['target_key_value_relation']} | {row['skill_name_value_relation']} | "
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
    for field in RAW_LINKED_SIGNAL_FIELDS:
        item = report["signals"][field]["skill_descriptor_value_relation_counts"]
        cells = []
        for descriptor in ("name", "id", "cost"):
            values = item[descriptor]
            cells.append(", ".join(
                f"{bucket}={values[bucket]:,}"
                for bucket in VALUE_RELATION_BUCKETS if values[bucket]
            ) or "none")
        lines.append(f"| {field} | {cells[0]} | {cells[1]} | {cells[2]} |")
    lines.extend(["", "## Counter/splash formula context (separate signal domain)", ""])
    counter_splash = report["counter_splash_formula_context"]
    lines.extend([
        "These five formula leaves are not part of the 15-field R246 event-linked mechanics inventory. They reuse the same typed raw→standalone candidate join; no formula values, participant/skill identifiers or skill names are emitted.",
        "",
        "| Shared join denominator | Count |",
        "|---|---:|",
    ])
    for key, value in counter_splash["shared_typed_join_denominators"].items():
        if isinstance(value, dict):
            for outcome in JOIN_OUTCOMES:
                lines.append(f"| {key}.{outcome} | {value[outcome]:,} |")
        else:
            lines.append(f"| {key} | {value:,} |")
    lines.extend([
        "",
        "| Formula field | Both present | Embedded only | Standalone only | Neither | Candidate pairs with either | Context signatures |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ])
    for field in COUNTER_SPLASH_FORMULA_FIELDS:
        item = counter_splash["per_signal"][field]
        patterns = item["signal_path_presence_pattern_counts"]
        lines.append(
            f"| {field} | {patterns['both_present']:,} | {patterns['embedded_only']:,} | "
            f"{patterns['standalone_only']:,} | {patterns['neither_present']:,} | "
            f"{item['candidate_pairs_with_either_signal_path_present']:,} | "
            f"{item['context_signature_count']:,} |"
        )
    lines.extend(["", "## Focused named-skill source evidence", ""])
    focused = report.get("focused_skill_evidence", {}).get("by_skill_alias", {})
    lines.extend([
        "These exact-name filters use canonical entries from data/skill_book.json; output contains only fixed skill aliases, state categories and counts. The standalone denominator includes every matching row in the full logs family, whether or not an embedded raw event link exists.",
        "",
        "| Skill alias | Standalone logs | Embedded candidate pairs | Embedded occurrences | Unique links | Target object absent | Target HP positive-to-zero |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ])
    for alias, item in sorted(focused.items()):
        absent_targets = item["standalone_target_object_shape_counts"].get("absent", 0)
        lines.append(
            f"| {alias} | {item['standalone_log_rows']:,} | {item['embedded_candidate_pairs']:,} | "
            f"{item['embedded_event_occurrences_with_valid_candidate']:,} | "
            f"{item['uniquely_linked_embedded_event_occurrences']:,} | "
            f"{absent_targets:,} | {item['standalone_target_hp_positive_to_zero_rows']:,} |"
        )
        for field in (
            "standalone_top_level_kind_counts",
            "standalone_details_kind_counts",
            "standalone_actor_key_state_counts",
            "standalone_target_key_state_counts",
            "standalone_target_side_counts",
            "standalone_actor_target_side_relation_counts",
            "standalone_effect_object_shape_counts",
            "standalone_log_id_source_state_counts",
            "standalone_turn_no_source_state_counts",
        ):
            values = item[field]
            lines.append(f"- {alias} {field}: " + (
                ", ".join(f"{key}={value:,}" for key, value in values.items()) or "none"
            ))
        hp_pairs = item["standalone_target_hp_before_after_state_pairs"]
        lines.append(f"- {alias} target HP before/after states: " + (
            ", ".join(
                f"{row['before_state']}→{row['after_state']}={row['rows']:,}"
                for row in hp_pairs
            ) or "none"
        ))
        for formula_field, values in item["standalone_formula_source_state_counts"].items():
            present = {key: value for key, value in values.items() if key not in ("missing", "parent_missing")}
            if present:
                lines.append(f"- {alias} formula.{formula_field}: " + ", ".join(
                    f"{key}={value:,}" for key, value in present.items()
                ))
        lines.append(
            f"- {alias} linked embedded actor→target side relations: " +
            ", ".join(
                f"{key}={value:,}"
                for key, value in item["linked_embedded_actor_target_side_relation_counts"].items()
                if value
            ) +
            "; linked standalone actor→target side relations: " +
            ", ".join(
                f"{key}={value:,}"
                for key, value in item["linked_standalone_actor_target_side_relation_counts"].items()
                if value
            )
        )
        lines.append(
            f"- {alias} embedded/standalone side relation pairs: " +
            ", ".join(
                f"{row['embedded_relation']}→{row['standalone_relation']}={row['embedded_event_occurrences']:,}"
                for row in item["linked_actor_target_side_relation_pairs"]
            )
        )
        lines.append(
            f"- {alias} linked actor-key relations: "
            ", ".join(
                f"{key}={value:,}" for key, value in item["linked_actor_key_value_relation_counts"].items()
                if value
            ) +
            "; linked target-key relations: " +
            ", ".join(
                f"{key}={value:,}" for key, value in item["linked_target_key_value_relation_counts"].items()
                if value
            )
        )
        lines.append(
            f"- {alias} embedded candidate outcomes: " +
            ", ".join(
                f"{key}={value:,}" for key, value in item["embedded_candidate_pairs_by_join_outcome"].items()
                if value
            )
        )
    poison = report["target_poisoned_attack_context"]
    lines.extend(["", "## Target-poisoned attack context", ""])
    lines.extend([
        "Only embedded attack rows with a present target_poisoned_before_exchange path are included. Values are reduced to source-state categories. Canonical skill codes are emitted only when the exact skill name maps through the pinned repository skill book; names and unknown strings are never emitted. Cross-family comparisons include only one-row typed same-match candidate links.",
        "",
        f"- Embedded attack occurrences with signal: {poison['raw_attack_event_occurrences_with_signal']:,}",
        f"- Raw signal states: " + (", ".join(f"{key}={value:,}" for key, value in poison["raw_signal_source_state_counts"].items()) or "none"),
        f"- Typed candidate pairs: " + (", ".join(f"{key}={value:,}" for key, value in poison["candidate_pairs_by_join_outcome"].items() if value) or "none"),
        f"- Unique linked occurrences: {poison['uniquely_linked_embedded_event_occurrences']:,}",
        "",
        "| Canonical skill code | Raw attack occurrences | Unique linked embedded | Unique linked standalone |",
        "|---|---:|---:|---:|",
    ])
    raw_names = poison["raw_canonical_skill_code_counts"]
    embedded_names = poison["uniquely_linked_embedded_canonical_skill_code_counts"]
    standalone_names = poison["uniquely_linked_standalone_canonical_skill_code_counts"]
    for name in sorted(set(raw_names) | set(embedded_names) | set(standalone_names)):
        lines.append(
            f"| {name} | {raw_names.get(name, 0):,} | "
            f"{embedded_names.get(name, 0):,} | {standalone_names.get(name, 0):,} |"
        )
    lines.extend([
        "",
        "| Relation | Same value | Different value | Type mismatch | Both unavailable | Embedded unavailable | Standalone unavailable |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ])
    for label, field in (
        ("Actor key", "actor_key_value_relation_counts"),
        ("Target key", "target_key_value_relation_counts"),
        ("Skill name", "skill_name_value_relation_counts"),
        ("Skill ID", "skill_id_value_relation_counts"),
        ("Skill cost", "skill_cost_value_relation_counts"),
    ):
        values = poison[field]
        lines.append("| " + label + " | " + " | ".join(f"{values[key]:,}" for key in VALUE_RELATION_BUCKETS) + " |")
    lines.extend([
        "",
        "Context signatures:",
        "",
        "| Embedded signal | Standalone signal | Embedded canonical skill | Standalone canonical skill | Actor/target key relation | Skill name/ID/cost relation | Actor/target side relation | Occurrences |",
        "|---|---|---|---|---|---|---|---:|",
    ])
    for row in sorted(poison["context_signatures"], key=lambda item: (
        -item["embedded_event_occurrences"],
        item["embedded_signal_state"], item["embedded_canonical_skill_code"]
    ))[:12]:
        lines.append(
            f"| {row['embedded_signal_state']} | {row['standalone_signal_state']} | "
            f"{row['embedded_canonical_skill_code']} | {row['standalone_canonical_skill_code']} | "
            f"{row['actor_key_relation']} / {row['target_key_relation']} | "
            f"{row['skill_name_relation']} / {row['skill_id_relation']} / {row['skill_cost_relation']} | "
            f"{row['embedded_actor_target_side_relation']} / {row['standalone_actor_target_side_relation']} | "
            f"{row['embedded_event_occurrences']:,} |"
        )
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
