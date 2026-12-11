#!/usr/bin/env python3
"""Bounded aggregate-only solo resource/action search over pinned source parts 1-13."""
from __future__ import annotations
import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable

RUN_ID = 47816824681
MANIFEST_SHA = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
LOG_ROWS, MATCH_ROWS = 7_016_751, 29_756
PARTS = tuple(range(1, 14))
CLASSES = ("Cleric", "Hunter", "Mage", "Warrior")
CONTROL = ("Paladin", "Judgment Bash", "Oath")
CONTROL_CLASS, CONTROL_SKILL, CONTROL_RESOURCE = CONTROL
TRANSITION = {"before": 0, "consumed_before_gain": 0, "after": 25, "max": 100}
EVENT_KIND_ALIASES = {
    "attack": "attack", "damage": "damage", "heal": "heal", "effect": "effect",
    "effect_apply": "effect_apply", "effect_applied": "effect_apply", "apply_effect": "effect_apply",
    "effect_tick": "effect_tick", "tick_effect": "effect_tick",
    "effect_expire": "effect_expire", "expire_effect": "effect_expire",
    "effect_clear": "effect_clear", "clear_effect": "effect_clear",
    "revive": "revive", "death": "death", "shield": "shield", "buff": "buff",
    "debuff": "debuff", "resource": "resource", "turn": "turn", "status": "status",
    "skill": "skill", "critical": "critical", "crit": "critical", "counter": "counter",
    "retaliation": "retaliation", "passive": "passive",
}


def safe_event_kind(value: Any) -> str:
    if not isinstance(value, str):
        return "missing" if value is None else "non_string"
    normalized = value.strip().casefold().replace("-", "_").replace(" ", "_")
    if not normalized:
        return "empty"
    return EVENT_KIND_ALIASES.get(normalized, "other_redacted")


class SearchError(ValueError):
    pass


def token(value: Any) -> str | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, str):
        return "s:" + value if value.strip() else None
    if isinstance(value, int):
        return "i:" + str(value)
    if isinstance(value, float) and value.is_integer():
        return "f:" + repr(value)
    return None


def exact_int(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return None


def exact_transition(value: Any) -> bool:
    return isinstance(value, dict) and all(exact_int(value.get(k)) == v for k, v in TRANSITION.items())


def d_of(record: Any) -> dict[str, Any] | None:
    return record.get("d") if isinstance(record, dict) and isinstance(record.get("d"), dict) else None


def roster_map(data: dict[str, Any]) -> tuple[dict[str, dict[str, str]], dict[str, int]]:
    roster = data.get("roster")
    if not isinstance(roster, dict):
        return {}, {"invalid": 1}
    result: dict[str, dict[str, str]] = {}
    counts = Counter()
    duplicates = 0
    for map_key, member in roster.items():
        if not isinstance(member, dict):
            continue
        side, cls = member.get("side"), member.get("cls")
        if side not in ("ally", "enemy") or not isinstance(cls, str) or not cls.strip():
            continue
        counts[side] += 1
        descriptor = {"side": side, "class_name": cls}
        raw = member.get("raw")
        candidates = [token(map_key), token(raw.get("key")) if isinstance(raw, dict) else None]
        for key in candidates:
            if key is None:
                continue
            if key in result and result[key] != descriptor:
                duplicates += 1
                result.pop(key, None)
            else:
                result[key] = descriptor
    return result, {
        "ally": counts["ally"], "enemy": counts["enemy"],
        "other": sum(1 for m in roster.values() if isinstance(m, dict) and m.get("side") not in ("ally", "enemy")),
        "duplicates": duplicates,
    }


def match_index(records: Iterable[dict[str, Any]]) -> tuple[dict[str, dict[str, Any]], Counter]:
    result: dict[str, dict[str, Any]] = {}
    seen_match_keys: set[str] = set()
    ambiguous_match_keys: set[str] = set()
    counts = Counter()
    for record in records:
        counts["match_rows"] += 1
        data = d_of(record)
        if data is None:
            counts["malformed_match_rows"] += 1
            continue

        # Match identity is global to the selected summary index, not to the
        # subset that later passes solo/roster filters. Once a parseable ID is
        # repeated, no occurrence of that ID can be treated as authoritative:
        # the conflicting row may be team-mode or have an incomplete roster.
        key = token(data.get("matchId"))
        if key is None:
            if data.get("mode") == "solo":
                counts["solo_missing_match_id"] += 1
            continue
        if key in ambiguous_match_keys:
            counts["duplicate_match_keys"] += 1
            continue
        if key in seen_match_keys:
            counts["duplicate_match_keys"] += 1
            ambiguous_match_keys.add(key)
            result.pop(key, None)
            continue
        seen_match_keys.add(key)

        if data.get("mode") != "solo":
            continue
        roster, shape = roster_map(data)
        if shape["ally"] != 1 or shape["enemy"] != 1 or shape["other"] or shape["duplicates"]:
            counts["solo_roster_not_exact_1v1"] += 1
            continue
        result[key] = {
            "roster": roster,
            "logs_complete": data.get("logsComplete") is True,
            "logs_seen": exact_int(data.get("logsSeen")),
        }
        counts["solo_exact_1v1_matches"] += 1
    return result, counts


def attack_skills(book: dict[str, Any]) -> dict[str, set[str]]:
    kits, descriptors = book.get("kits"), book.get("skills")
    if not isinstance(kits, dict) or not isinstance(descriptors, dict):
        raise SearchError("skill_book kits/skills are missing")
    result = {}
    for cls in CLASSES + (CONTROL[0],):
        if not isinstance(kits.get(cls), list):
            raise SearchError("canonical kit missing for " + cls)
        result[cls] = {
            name for name in kits[cls]
            if isinstance(name, str) and isinstance(descriptors.get(name), dict)
            and descriptors[name].get("kind") == "atk" and descriptors[name].get("ult") is not True
        }
    if CONTROL[1] not in result[CONTROL[0]]:
        raise SearchError("R188 Judgment Bash positive-control skill is not in Paladin kit")
    return result


def event_context(data: dict[str, Any], match: dict[str, Any]):
    details = data.get("details")
    if not isinstance(details, dict):
        return None, None, "details_missing"
    actor = details.get("actor")
    if not isinstance(actor, dict):
        return None, None, "actor_missing"
    actor_key = token(actor.get("key"))
    member = match["roster"].get(actor_key) if actor_key is not None else None
    if member is None:
        return None, None, "actor_unbound"
    # The exact actor key is already bound to a unique member of this match's
    # one-per-side roster. actor.side may be absent/null on resource rows; use
    # the roster mapping in that case, but reject any supplied contradictory or
    # malformed side value.
    if "side" in actor and actor.get("side") is not None:
        side = actor.get("side")
        if side not in ("ally", "enemy") or side != member["side"]:
            return None, member["class_name"], "actor_side_mismatch"
    skill = details.get("skill")
    name = skill.get("name") if isinstance(skill, dict) else None
    if not isinstance(name, str) or not name.strip():
        return None, member["class_name"], "skill_missing"
    turn, log_id, timestamp = exact_int(data.get("turnNo")), exact_int(data.get("logId")), data.get("dt")
    if turn is None or log_id is None or not isinstance(timestamp, str) or not timestamp.strip():
        return None, member["class_name"], "turn_log_or_timestamp_missing"
    # Timestamp is compared byte-for-byte only; no unit/timezone/order is inferred.
    return (actor_key, name, turn, timestamp), member["class_name"], None


def analyze(matches: Iterable[dict[str, Any]], logs: Iterable[dict[str, Any]], book: dict[str, Any],
            scan: dict[str, Any]) -> dict[str, Any]:
    skills = attack_skills(book)
    match_rows, match_counts = match_index(matches)
    allowed_classes = set(CLASSES + (CONTROL[0],))
    classes_per_match = {
        mk: {m["class_name"] for m in match["roster"].values() if m["class_name"] in allowed_classes}
        for mk, match in match_rows.items()
    }
    logs_per_match = Counter()
    unresolved = Counter()
    missing_kind = Counter()
    side_mismatch = Counter()
    attack_rows = Counter()
    event_groups: dict[tuple[str, str, tuple[Any, ...]], dict[str, list[dict[str, Any]]]] = defaultdict(
        lambda: {"resource": [], "attack": []}
    )
    selected_log_rows = 0
    kind_diagnostics = Counter()
    r188_row_diagnostics = Counter()
    r188_class_match_count = sum(
        1 for match in match_rows.values()
        if any(member["class_name"] == CONTROL_CLASS for member in match["roster"].values())
    )
    for record in logs:
        data = d_of(record)
        if data is None:
            continue
        mk = token(data.get("matchId"))
        match = match_rows.get(mk) if mk is not None else None
        if match is None:
            continue
        selected_log_rows += 1
        logs_per_match[mk] += 1
        details = data.get("details")
        top_category = safe_event_kind(data.get("kind"))
        detail_category = safe_event_kind(details.get("kind")) if isinstance(details, dict) else "details_missing"
        kind_diagnostics["top:" + top_category] += 1
        kind_diagnostics["details:" + detail_category] += 1
        if isinstance(details, dict):
            actor_obj = details.get("actor")
            actor_key = token(actor_obj.get("key")) if isinstance(actor_obj, dict) else None
            roster_actor = match["roster"].get(actor_key) if actor_key is not None else None
            skill_obj = details.get("skill")
            skill_name = skill_obj.get("name") if isinstance(skill_obj, dict) else None
            formula_obj = details.get("formula")
            resource_name = formula_obj.get("resource") if isinstance(formula_obj, dict) else None
            relevant_control_row = (
                (roster_actor is not None and roster_actor["class_name"] == CONTROL_CLASS)
                or skill_name == CONTROL_SKILL
                or resource_name == CONTROL_RESOURCE
            )
            if relevant_control_row:
                r188_row_diagnostics["related_rows"] += 1
                r188_row_diagnostics["top:" + top_category] += 1
                r188_row_diagnostics["details:" + detail_category] += 1
                r188_row_diagnostics["actor_key_bound_to_roster" if roster_actor is not None else "actor_key_unbound_or_missing"] += 1
                side_value = actor_obj.get("side") if isinstance(actor_obj, dict) else None
                if side_value not in ("ally", "enemy"):
                    side_state = "missing_or_other"
                elif roster_actor is not None and side_value == roster_actor["side"]:
                    side_state = "matches_roster"
                else:
                    side_state = "mismatch_or_no_roster_binding"
                r188_row_diagnostics["actor_side:" + side_state] += 1
                r188_row_diagnostics["judgment_bash_skill_name"] += int(skill_name == CONTROL_SKILL)
                r188_row_diagnostics["oath_resource_name"] += int(resource_name == CONTROL_RESOURCE)
                r188_row_diagnostics["exact_transition"] += int(exact_transition(formula_obj))
                r188_row_diagnostics["log_id_present"] += int(exact_int(data.get("logId")) is not None)
                r188_row_diagnostics["turn_present"] += int(exact_int(data.get("turnNo")) is not None)
                timestamp = data.get("dt")
                r188_row_diagnostics["timestamp_present"] += int(isinstance(timestamp, str) and bool(timestamp.strip()))
        else:
            r188_row_diagnostics["details_missing_rows"] += 1
        details = data.get("details")
        if not isinstance(details, dict):
            for cls in classes_per_match[mk]:
                unresolved[cls] += 1
            continue
        top_kind = safe_event_kind(data.get("kind"))
        detail_kind = safe_event_kind(details.get("kind"))
        formula = details.get("formula")
        resource_signal = (
            isinstance(formula, dict)
            and isinstance(formula.get("resource"), str)
            and bool(formula["resource"].strip())
            and any(field in formula for field in TRANSITION)
        )
        attack_signal = top_kind == "attack" or detail_kind == "attack"
        # Resource transitions are identified by their explicit typed formula
        # fields. Their outer event-kind labels may be a generic/redacted
        # category in the pinned source. Successful attack rows use the fixed
        # attack category at either of the two maintained kind paths.
        if resource_signal:
            kind = "resource"
        elif attack_signal:
            kind = "attack"
        else:
            if data.get("kind") is None and details.get("kind") is None:
                for cls in classes_per_match[mk]:
                    missing_kind[cls] += 1
                    unresolved[cls] += 1
            continue
        context, cls, error = event_context(data, match)
        if error:
            if cls in allowed_classes:
                unresolved[cls] += 1
                if error == "actor_side_mismatch":
                    side_mismatch[cls] += 1
            else:
                for possible_cls in classes_per_match[mk]:
                    unresolved[possible_cls] += 1
            continue
        if cls not in allowed_classes or context[1] not in skills[cls]:
            continue
        log_id = exact_int(data.get("logId"))
        if log_id is None:
            unresolved[cls] += 1
            continue
        if kind == "attack":
            attack_rows[(cls, context[1])] += 1
            event_groups[(mk, cls, context)]["attack"].append({"log_id": log_id})
        else:
            formula = details.get("formula")
            resource = formula.get("resource") if isinstance(formula, dict) else None
            if not isinstance(resource, str) or not resource.strip():
                unresolved[cls] += 1
                resource = None
            event_groups[(mk, cls, context)]["resource"].append({
                "log_id": log_id,
                "resource": resource,
                "transition_exact": exact_transition(formula),
            })

    pairs: dict[tuple[str, str, str], Counter] = defaultdict(Counter)
    pair_matches: dict[tuple[str, str, str], set[str]] = defaultdict(set)
    ambiguous = Counter()
    for (mk, cls, context), group in event_groups.items():
        resources, attacks = group["resource"], group["attack"]
        if not resources or not attacks:
            continue
        if len(resources) != 1 or len(attacks) != 1:
            ambiguous[cls] += 1
            unresolved[cls] += 1
            continue
        resource, attack = resources[0], attacks[0]
        resource_name = resource["resource"] or "resource_name_unavailable"
        key = (cls, context[1], resource_name)
        if attack["log_id"] == resource["log_id"] + 1:
            pairs[key]["adjacent"] += 1
            if resource["resource"] is not None and resource["transition_exact"]:
                pairs[key]["qualifying"] += 1
                pair_matches[key].add(mk)
            else:
                pairs[key]["adjacent_controls"] += 1
        else:
            pairs[key]["nonadjacent_controls"] += 1

    target = {}
    for cls in CLASSES:
        class_matches = {mk for mk, match in match_rows.items()
                         if any(m["class_name"] == cls for m in match["roster"].values())}
        complete = sum(
            1 for mk in class_matches
            if match_rows[mk]["logs_complete"]
            and match_rows[mk]["logs_seen"] is not None
            and match_rows[mk]["logs_seen"] == logs_per_match.get(mk, 0)
        )
        rows, controls, unique = [], 0, set()
        exact_count = adjacent_count = 0
        for (row_cls, skill, resource), counts in sorted(pairs.items()):
            if row_cls != cls:
                continue
            exact = int(counts["qualifying"])
            adjacent = int(counts["adjacent"])
            exact_count += exact
            adjacent_count += adjacent
            controls += int(counts["adjacent_controls"] + counts["nonadjacent_controls"])
            unique.update(pair_matches[(row_cls, skill, resource)])
            rows.append({
                "skill": skill, "resource": resource, "adjacent_pair_count": adjacent,
                "qualifying_pair_count": exact,
                "unique_match_count": len(pair_matches[(row_cls, skill, resource)]),
                "nonqualifying_adjacent_control_count": int(counts["adjacent_controls"]),
                "nonadjacent_same_context_control_count": int(counts["nonadjacent_controls"]),
            })
        action_count = int(sum(v for (c, _), v in attack_rows.items() if c == cls))
        unresolved_count = int(unresolved[cls])
        complete_negative = (
            bool(class_matches) and complete == len(class_matches) and unresolved_count == 0
            and action_count > 0 and controls > 0
        )
        disposition = (
            "supported_candidate_found" if exact_count > 0 else
            "no_qualifying_pair_in_pinned_evidence" if complete_negative else
            "not_measurable_from_pinned_window"
        )
        target[cls] = {
            "solo_one_per_side_match_denominator": len(class_matches),
            "complete_log_match_count": complete,
            "incomplete_or_unverified_log_match_count": len(class_matches) - complete,
            "canonical_nonultimate_attack_action_rows": action_count,
            "adjacent_resource_action_pair_count": adjacent_count,
            "qualifying_resource_action_pair_count": exact_count,
            "unique_matches_with_qualifying_pair": len(unique),
            "nonqualifying_or_nonadjacent_control_count": controls,
            "unresolved_identity_or_context_rows": unresolved_count,
            "actor_side_mismatch_rows": int(side_mismatch[cls]),
            "missing_event_kind_rows": int(missing_kind[cls]),
            "ambiguous_same_context_groups": int(ambiguous[cls]),
            "pair_disposition": disposition,
            "pairs": rows,
        }

    control_count, control_matches, control_rows = 0, set(), []
    for (cls, skill, resource), counts in sorted(pairs.items()):
        if (cls, skill) == CONTROL[:2]:
            row = {
                "resource": resource,
                "adjacent_pair_count": int(counts["adjacent"]),
                "qualifying_pair_count": int(counts["qualifying"]),
                "unique_match_count": len(pair_matches[(cls, skill, resource)]),
            }
            control_rows.append(row)
            control_count += row["qualifying_pair_count"]
            control_matches.update(pair_matches[(cls, skill, resource)])
    if control_count != 75 or len(control_matches) != 74:
        class_denominators = {
            class_name: sum(
                1 for match in match_rows.values()
                if any(member["class_name"] == class_name for member in match["roster"].values())
            )
            for class_name in CLASSES
        }
        diagnostics = {
            "selected_match_summaries": len(match_rows),
            "matched_log_rows": selected_log_rows,
            "match_summary_shape_counts": {key: int(value) for key, value in sorted(match_counts.items())},
            "control_class_solo_match_denominator": r188_class_match_count,
            "target_class_solo_match_denominators": class_denominators,
            "allowlisted_kind_categories": {key: int(value) for key, value in sorted(kind_diagnostics.items())},
            "r188_related_row_field_states": {key: int(value) for key, value in sorted(r188_row_diagnostics.items())},
        }
        raise SearchError(
            "R188 positive control mismatch: expected 75 Judgment Bash/Oath pairs / 74 matches; "
            "observed {}/{}; aggregate_diagnostics={}".format(
                control_count, len(control_matches), json.dumps(diagnostics, sort_keys=True)
            )
        )

    return {
        "schema": "veyra.historical_pvp_solo_resource_action_pair_search.r489.v1",
        "source": {
            "workflow_run_id": RUN_ID,
            "archive_sha256": scan["archive_sha256"],
            "manifest_sha256": MANIFEST_SHA,
            "logs_parquet_sha256": scan["logs_parquet_sha256"],
            "matches_parquet_sha256": scan["matches_parquet_sha256"],
            "Parquet SHA values are pinned manifest metadata; full file rehash not repeated": True,
        },
        "window": {
            "capture_parts": list(PARTS),
            "selected_source_shard_rows": scan["selected_source_shard_rows"],
            "selected_log_row_groups": scan["selected_row_groups"],
            "total_log_row_groups": scan["total_log_row_groups"],
            "selected_match_summary_rows": scan["selected_match_summary_rows"],
            "total_match_summary_rows": scan["total_match_summary_rows"],
            "match_summary_scope": "row-level source_shard filter over the small matches Parquet index",
            "explicit_mode": "solo",
            "roster_shape": "exactly one ally and one enemy",
            "pair_rule": "same match/actor/skill/turn/timestamp; action logId = resource logId + 1",
            "resource_transition": TRANSITION,
            "timestamp": "byte-for-byte equality only; unit/timezone/order unverified",
        },
        "r188_positive_control": {
            "skill": CONTROL_SKILL,
            "resource": CONTROL_RESOURCE,
            "qualifying_pairs": control_count,
            "unique_matches": len(control_matches),
            "rows": control_rows,
            "reproduced_expected_75_pairs_74_matches": True,
        },
        "target_classes": target,
        "limitations": [
            "A positive pair is historical action/resource evidence, not a complete legal-action set, current inventory or authorization.",
            "A negative disposition requires complete/reconciled logs for every matching class/solo match, no unresolved identity/context rows, observed candidate attacks and control pairs.",
            "R182/R187/R190 5v5 evidence, R189 Heal/Revive no-resource evidence and Tier-1 synthetic sibling audits are not transferred into this solo query.",
            "No raw rows, match IDs, player keys/names, timestamps or identifier hashes are emitted.",
        ],
        "scope": {
            "raw_values_emitted": False,
            "identifiers_emitted": False,
            "candidate_coverage_receipt_created": False,
            "training_or_later_partition_accessed": False,
        },
    }


def file_sha(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def pinned_manifest(artifact_dir: Path) -> tuple[dict[str, Any], str]:
    path = artifact_dir / "manifest.json"
    if not path.is_file() or file_sha(path) != MANIFEST_SHA:
        raise SearchError("pinned manifest identity mismatch")
    manifest = json.loads(path.read_text(encoding="utf-8"))
    archive_sha = manifest.get("archive", {}).get("sha256")
    if not isinstance(archive_sha, str) or len(archive_sha) != 64:
        raise SearchError("pinned archive SHA-256 is absent or malformed")
    return manifest, archive_sha


def read_matches(path: Path, descriptor: dict[str, Any], scan: dict[str, Any]) -> list[dict[str, Any]]:
    import pyarrow.parquet as pq
    parquet = pq.ParquetFile(path)
    if parquet.metadata.num_rows != MATCH_ROWS or descriptor.get("rows") != MATCH_ROWS:
        raise SearchError("matches Parquet row denominator mismatch")
    scan["total_match_summary_rows"] = parquet.metadata.num_rows
    columns = set(parquet.schema_arrow.names)
    required = {"original_json", "source_shard", "source_archive_sha256"}
    if not required.issubset(columns):
        raise SearchError("matches Parquet lineage/original_json columns are incomplete")
    shards = {"veyra_pvp_capture.part{:04d}.ndjson".format(p) for p in PARTS}
    # The matches Parquet is only 29,756 rows and its row-group statistics
    # span both selected and out-of-window shards. Read this small index family
    # once, but parse a summary only when its own source_shard is in parts 1-13.
    # The much larger logs family remains strictly row-group-pruned below.
    output = []
    for batch in parquet.iter_batches(
        batch_size=4096,
        columns=["original_json", "source_shard", "source_archive_sha256"],
    ):
        raw = batch.column(batch.schema.get_field_index("original_json")).to_pylist()
        source_shards = batch.column(batch.schema.get_field_index("source_shard")).to_pylist()
        archive_shas = batch.column(batch.schema.get_field_index("source_archive_sha256")).to_pylist()
        for value, source_shard, archive_sha in zip(raw, source_shards, archive_shas):
            if source_shard not in shards:
                continue
            if archive_sha != scan["archive_sha256"]:
                raise SearchError("selected matches row archive identity differs from pinned manifest")
            if not isinstance(value, str):
                raise SearchError("matches original_json is absent/malformed")
            record = json.loads(value)
            if not isinstance(record, dict):
                raise SearchError("matches row is not a JSON object")
            output.append(record)
    if not output:
        raise SearchError("no match summaries intersect the declared source parts 1-13")
    scan["selected_match_summary_rows"] = len(output)
    return output


def row_groups_for_parts(parquet: Any, selected_shards: set[str]) -> list[int]:
    column = parquet.schema_arrow.get_field_index("source_shard")
    if column < 0:
        raise SearchError("Parquet source_shard column is missing")
    groups = []
    for index in range(parquet.metadata.num_row_groups):
        stats = parquet.metadata.row_group(index).column(column).statistics
        if stats is None or not stats.has_min_max:
            raise SearchError("source_shard row-group min/max statistics are required")
        if stats.max >= min(selected_shards) and stats.min <= max(selected_shards):
            groups.append(index)
    if not groups or len(groups) == parquet.metadata.num_row_groups:
        raise SearchError("source-shard pruning did not exclude row groups outside parts 1-13")
    return groups


def iter_logs(path: Path, descriptor: dict[str, Any], scan: dict[str, Any]):
    import pyarrow.parquet as pq
    parquet = pq.ParquetFile(path)
    if parquet.metadata.num_rows != LOG_ROWS or descriptor.get("rows") != LOG_ROWS:
        raise SearchError("logs Parquet row denominator mismatch")
    shards = {"veyra_pvp_capture.part{:04d}.ndjson".format(p) for p in PARTS}
    groups = row_groups_for_parts(parquet, shards)
    scan["selected_row_groups"] = len(groups)
    scan["total_log_row_groups"] = parquet.metadata.num_row_groups
    selected = 0
    for batch in parquet.iter_batches(
        batch_size=8192,
        row_groups=groups,
        columns=["original_json", "source_shard", "source_archive_sha256"],
    ):
        raw = batch.column(batch.schema.get_field_index("original_json")).to_pylist()
        shard = batch.column(batch.schema.get_field_index("source_shard")).to_pylist()
        archive = batch.column(batch.schema.get_field_index("source_archive_sha256")).to_pylist()
        for raw_json, source_shard, archive_sha in zip(raw, shard, archive):
            if source_shard not in shards:
                continue
            if archive_sha != scan["archive_sha256"] or not isinstance(raw_json, str):
                raise SearchError("selected row archive identity or original_json is invalid")
            record = json.loads(raw_json)
            if not isinstance(record, dict):
                raise SearchError("selected original_json row is not an object")
            selected += 1
            yield record
    scan["selected_source_shard_rows"] = selected


def analyse_artifact(artifact_dir: Path, skill_book_path: Path) -> dict[str, Any]:
    import pyarrow.parquet as pq
    manifest, archive_sha = pinned_manifest(artifact_dir)
    meta = manifest.get("parquet", {})
    for family in ("logs", "matches"):
        if not isinstance(meta.get(family), dict):
            raise SearchError("pinned Parquet descriptor is missing for " + family)
    logs_descriptor, matches_descriptor = meta["logs"], meta["matches"]
    logs_path, matches_path = artifact_dir / logs_descriptor["path"], artifact_dir / matches_descriptor["path"]
    for path, descriptor in ((logs_path, logs_descriptor), (matches_path, matches_descriptor)):
        if not path.is_file() or path.stat().st_size != descriptor["bytes"]:
            raise SearchError("pinned Parquet path/byte-count mismatch")
    scan = {
        "archive_sha256": archive_sha,
        "logs_parquet_sha256": logs_descriptor["sha256"],
        "matches_parquet_sha256": matches_descriptor["sha256"],
    }
    matches = read_matches(matches_path, matches_descriptor, scan)
    # The generator exhausts the selected row groups before returning the report.
    result = analyze(matches, iter_logs(logs_path, logs_descriptor, scan),
                     json.loads(skill_book_path.read_text(encoding="utf-8")), scan)
    if "selected_source_shard_rows" not in scan:
        raise SearchError("bounded source-shard scan did not complete")
    return result


def markdown(result: dict[str, Any]) -> str:
    lines = [
        "# Bounded solo resource/action pair search",
        "",
        "Aggregate-only evidence from the R188 solo window (source parts 1-13).",
        "",
        "- Pinned source run: {}".format(RUN_ID),
        "- Selected log rows: {:,}".format(result["window"]["selected_source_shard_rows"]),
        "- Selected / total log row groups: {} / {}".format(
            result["window"]["selected_log_row_groups"], result["window"]["total_log_row_groups"]),
        "- Selected / total match-summary rows: {:,} / {:,}".format(
            result["window"]["selected_match_summary_rows"], result["window"]["total_match_summary_rows"]),
        "- Match-summary scope: {}".format(result["window"]["match_summary_scope"]),
        "- R188 control: {} pairs / {} matches".format(
            result["r188_positive_control"]["qualifying_pairs"],
            result["r188_positive_control"]["unique_matches"]),
        "",
        "| Class | Solo matches | Complete logs | Candidate attack rows | Adjacent pairs | Exact pairs | Unique exact matches | Controls | Disposition |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---|",
    ]
    for cls in CLASSES:
        row = result["target_classes"][cls]
        lines.append("| {} | {} | {} | {} | {} | {} | {} | {} | {} |".format(
            cls, row["solo_one_per_side_match_denominator"], row["complete_log_match_count"],
            row["canonical_nonultimate_attack_action_rows"], row["adjacent_resource_action_pair_count"],
            row["qualifying_resource_action_pair_count"], row["unique_matches_with_qualifying_pair"],
            row["nonqualifying_or_nonadjacent_control_count"], row["pair_disposition"]))
    lines.extend(["", "## Exact skill/resource scopes", ""])
    for cls in CLASSES:
        lines.extend(["### " + cls, ""])
        pairs = result["target_classes"][cls]["pairs"]
        if not pairs:
            lines.append("- No same-context resource/action pairs observed.")
        else:
            lines.extend(["| Skill | Resource | Adjacent | Exact | Matches | Adjacent controls | Nonadjacent controls |",
                          "|---|---|---:|---:|---:|---:|---:|"])
            for row in pairs:
                lines.append("| {} | {} | {} | {} | {} | {} | {} |".format(
                    row["skill"], row["resource"], row["adjacent_pair_count"],
                    row["qualifying_pair_count"], row["unique_match_count"],
                    row["nonqualifying_adjacent_control_count"], row["nonadjacent_same_context_control_count"]))
        lines.append("")
    lines.extend([
        "## Scope limits", "",
        "- Only explicit solo mode with exactly one ally and one enemy roster member is included.",
        "- Joins require exact same-match, actor, skill, turn and byte-identical timestamp; no timestamp units/timezone/order are inferred.",
        "- A qualifying pair requires adjacent log IDs, resource before action and before=0 / consumed_before_gain=0 / after=25 / max=100.",
        "- A negative disposition additionally requires complete/reconciled logs for every class-matched solo match and a nonqualifying/nonadjacent control denominator.",
        "- Historical usage is not a complete legal-action set, current inventory, server permission or live authorization.",
        "- No candidate receipt rows, training roots or later partitions are created/accessed.",
    ])
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", type=Path, required=True)
    parser.add_argument("--skill-book", type=Path, default=Path("data/skill_book.json"))
    parser.add_argument("--output-json", type=Path, required=True)
    parser.add_argument("--output-markdown", type=Path, required=True)
    args = parser.parse_args(argv)
    result = analyse_artifact(args.artifact_dir, args.skill_book)
    args.output_json.parent.mkdir(parents=True, exist_ok=True)
    args.output_markdown.parent.mkdir(parents=True, exist_ok=True)
    args.output_json.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    args.output_markdown.write_text(markdown(result) + "\n", encoding="utf-8")
    print(json.dumps({
        "r188_control_pairs": result["r188_positive_control"]["qualifying_pairs"],
        "r188_control_matches": result["r188_positive_control"]["unique_matches"],
        "target_dispositions": {cls: result["target_classes"][cls]["pair_disposition"] for cls in CLASSES},
        "raw_values_emitted": False,
        "training_or_later_partition_accessed": False,
    }, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
