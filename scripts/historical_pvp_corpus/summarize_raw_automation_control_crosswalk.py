#!/usr/bin/env python3
"""Aggregate-only same-row cross-tab for raw match automation and viewer controls.

Reads only the pinned raw Parquet JSON column on an ephemeral CI runner.
Never emits source strings, identifiers, raw rows, or account/match values.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
from typing import Any, Iterable, Iterator

SOURCE_RUN_ID = 47816824681
COVERAGE_MANIFEST_SHA256 = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
SOURCE_ARCHIVE_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
RAW_ROWS = 42_296
EXPECTED_CONTEXT_ROWS = {"player": 56, "spectator": 42_240}
SIDE_LABELS = {"ally", "enemy", "spectator"}
CONTROL_PATHS = {
    "autoPlay": "d.state.match.auto_play",
    "partyAutoPlay": "d.state.match.party_auto_play",
    "fastEnemyTurns": "d.state.match.fast_enemy_turns",
    "soloControlMode": "d.state.match.solo_control_mode",
    "caravanAutoPlay": "d.state.me.caravan_auto_play",
    "fullyPlayerControlled": "d.state.match.fully_player_controlled",
}
VIEWER_PATHS = {
    "isSpectator": "d.state.viewer.is_spectator",
    "isPartyLeader": "d.state.viewer.is_party_leader",
    "canAct": "d.state.viewer.can_act",
    "canToggleAuto": "d.state.viewer.can_toggle_auto",
    "side": "d.state.viewer.side",
}


def _mapping(value: Any, label: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError(f"{label} must be an object")
    return value


def _boolean(value: Any, label: str) -> bool:
    if type(value) is not bool:
        raise ValueError(f"{label} must be an explicit boolean")
    return value


def _value_state(value: Any) -> str:
    if value is None:
        return "null"
    if type(value) is bool:
        return "boolean:boolean_true" if value else "boolean:boolean_false"
    if isinstance(value, (int, float)):
        if value == 0:
            return "number:number_zero"
        return "number:number_positive" if value > 0 else "number:number_negative"
    if isinstance(value, str):
        return "string:nonempty_string" if value.strip() else "string:empty_string"
    if isinstance(value, list):
        return "array:nonempty_array" if value else "array:empty_array"
    if isinstance(value, dict):
        return "object:nonempty_object" if value else "object:empty_object"
    return "other"


def _row_fields(record: dict[str, Any]) -> dict[str, Any]:
    data = _mapping(record.get("d"), "record data")
    state = _mapping(data.get("state"), "state")
    match = _mapping(state.get("match"), "match")
    me = _mapping(state.get("me"), "me")
    viewer = _mapping(state.get("viewer"), "viewer")

    spectator = _boolean(viewer.get("is_spectator"), "viewer.is_spectator")
    perspective = "spectator" if spectator else "player"
    side_value = viewer.get("side")
    if not isinstance(side_value, str) or not side_value:
        raise ValueError("viewer.side must be a nonempty string")
    side = side_value if side_value in SIDE_LABELS else "other"

    leader = _boolean(viewer.get("is_party_leader"), "viewer.is_party_leader")
    can_act = _boolean(viewer.get("can_act"), "viewer.can_act")
    can_toggle_auto = _boolean(viewer.get("can_toggle_auto"), "viewer.can_toggle_auto")

    auto_play = _boolean(match.get("auto_play"), "match.auto_play")
    party_auto_play = _boolean(match.get("party_auto_play"), "match.party_auto_play")
    fast_enemy_turns = _boolean(match.get("fast_enemy_turns"), "match.fast_enemy_turns")
    fully_player_controlled = _boolean(
        match.get("fully_player_controlled"), "match.fully_player_controlled"
    )

    solo_control_mode = _value_state(match.get("solo_control_mode"))
    if solo_control_mode != "string:nonempty_string":
        raise ValueError("match.solo_control_mode must be a nonempty string")

    if "caravan_auto_play" in me:
        caravan_state = _value_state(me["caravan_auto_play"])
        if caravan_state not in {"boolean:boolean_false", "boolean:boolean_true"}:
            raise ValueError("me.caravan_auto_play must be an explicit boolean when present")
    else:
        caravan_state = "missing"

    return {
        "perspective": perspective,
        "viewerSide": side,
        "isPartyLeader": leader,
        "canAct": can_act,
        "canToggleAuto": can_toggle_auto,
        "autoPlay": auto_play,
        "partyAutoPlay": party_auto_play,
        "fastEnemyTurns": fast_enemy_turns,
        "soloControlModeState": solo_control_mode,
        "caravanAutoPlayState": caravan_state,
        "fullyPlayerControlled": fully_player_controlled,
    }


def summarize_records(records: Iterable[dict[str, Any]]) -> dict[str, Any]:
    context_rows: Counter[str] = Counter()
    side_rows: Counter[tuple[str, str]] = Counter()
    tuple_rows: Counter[tuple[Any, ...]] = Counter()
    marginal_states: dict[str, dict[str, Counter[str]]] = {
        context: {name: Counter() for name in CONTROL_PATHS}
        for context in ("player", "spectator")
    }
    marginal_present: dict[str, dict[str, int]] = {
        context: {name: 0 for name in CONTROL_PATHS}
        for context in ("player", "spectator")
    }

    fields = (
        "isPartyLeader", "canAct", "canToggleAuto",
        "autoPlay", "partyAutoPlay", "fastEnemyTurns",
        "soloControlModeState", "caravanAutoPlayState",
        "fullyPlayerControlled",
    )
    for record in records:
        row = _row_fields(record)
        context = row["perspective"]
        context_rows[context] += 1
        side_rows[(context, row["viewerSide"])] += 1
        tuple_rows[(context, row["viewerSide"], *(row[field] for field in fields))] += 1

        for field, path in CONTROL_PATHS.items():
            if field == "caravanAutoPlay":
                state = row["caravanAutoPlayState"]
                if state == "missing":
                    continue
            elif field == "soloControlMode":
                state = row["soloControlModeState"]
            else:
                state = _value_state(row[field[0].lower() + field[1:]])
            marginal_present[context][field] += 1
            marginal_states[context][field][state] += 1

    cross_tab = []
    for key, count in sorted(tuple_rows.items()):
        (
            perspective, side, leader, can_act, can_toggle_auto,
            auto_play, party_auto_play, fast_enemy_turns,
            solo_state, caravan_state, fully_player_controlled,
        ) = key
        cross_tab.append({
            "perspective": perspective,
            "viewerSide": side,
            "isPartyLeader": leader,
            "canAct": can_act,
            "canToggleAuto": can_toggle_auto,
            "autoPlay": auto_play,
            "partyAutoPlay": party_auto_play,
            "fastEnemyTurns": fast_enemy_turns,
            "soloControlModeState": solo_state,
            "caravanAutoPlayState": caravan_state,
            "fullyPlayerControlled": fully_player_controlled,
            "snapshots": count,
        })

    marginals = {}
    for context in ("player", "spectator"):
        marginals[context] = {}
        for field in CONTROL_PATHS:
            rows = context_rows.get(context, 0)
            present = marginal_present[context][field]
            marginals[context][field] = {
                "rowsPresent": present,
                "rowsAbsent": rows - present,
                "stateCounts": dict(sorted(marginal_states[context][field].items())),
            }

    return {
        "snapshotCount": sum(context_rows.values()),
        "perspectiveCounts": {
            context: context_rows.get(context, 0)
            for context in ("player", "spectator")
        },
        "sideCounts": [
            {"perspective": context, "viewerSide": side, "snapshots": count}
            for (context, side), count in sorted(side_rows.items())
        ],
        "fieldMarginals": marginals,
        "crossTab": cross_tab,
    }


def validate_summary_against_coverage(
    summary: dict[str, Any], manifest: dict[str, Any]
) -> None:
    raw = _mapping(_mapping(manifest.get("families"), "families").get("raw"), "raw family")
    if raw.get("rows") != summary.get("snapshotCount"):
        raise ValueError("raw snapshot denominator mismatch")

    contexts = {
        item.get("perspective"): item
        for item in raw.get("field_path_coverage_by_context", [])
        if isinstance(item, dict)
    }
    expected_rows = {
        context: entry.get("rows")
        for context, entry in contexts.items()
        if context in {"player", "spectator"}
    }
    if expected_rows != summary.get("perspectiveCounts"):
        raise ValueError("player/spectator perspective denominators mismatch")

    for perspective, expected_count in expected_rows.items():
        context = contexts[perspective]
        for field, path in CONTROL_PATHS.items():
            present_rows = context.get("field_path_row_presence", {}).get(path, 0)
            absent_rows = expected_count - present_rows
            expected_states = context.get("field_path_value_states", {}).get(path, {})
            actual = summary["fieldMarginals"][perspective][field]
            if actual.get("rowsPresent") != present_rows:
                raise ValueError(f"row-presence mismatch for {perspective}.{field}")
            if actual.get("rowsAbsent") != absent_rows:
                raise ValueError(f"row-absence mismatch for {perspective}.{field}")
            if actual.get("stateCounts") != expected_states:
                raise ValueError(f"value-state mismatch for {perspective}.{field}")

    # The pinned report only classifies side as nonempty string, not a value
    # histogram. Reconcile side categories to perspective totals, not guessed
    # side marginals.
    side_totals: Counter[str] = Counter()
    for row in summary["sideCounts"]:
        side_totals[row["perspective"]] += row["snapshots"]
    if dict(side_totals) != expected_rows:
        raise ValueError("viewer-side row totals mismatch perspective denominators")

    cross_tab_totals: Counter[str] = Counter()
    for row in summary["crossTab"]:
        cross_tab_totals[row["perspective"]] += row["snapshots"]
    if dict(cross_tab_totals) != expected_rows:
        raise ValueError("automation cross-tab does not conserve perspective rows")


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _read_pinned_manifest(source_dir: Path) -> tuple[dict[str, Any], Path]:
    manifest_path = source_dir / "manifest.json"
    if not manifest_path.is_file() or _sha256_file(manifest_path) != COVERAGE_MANIFEST_SHA256:
        raise ValueError("pinned coverage manifest identity mismatch")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if (
        manifest.get("schema") != "veyra.historical_pvp_corpus_manifest.v1"
        or manifest.get("parser", {}).get("version") != "1.0.3"
        or manifest.get("archive", {}).get("sha256") != SOURCE_ARCHIVE_SHA256
    ):
        raise ValueError("pinned source metadata mismatch")
    return manifest, manifest_path


def _iter_raw_records(raw_path: Path) -> Iterator[dict[str, Any]]:
    try:
        import pyarrow.parquet as pq
    except ImportError as error:
        raise RuntimeError("pyarrow==18.1.0 is required for the pinned Parquet read") from error
    parquet = pq.ParquetFile(raw_path)
    if parquet.metadata.num_rows != RAW_ROWS or "original_json" not in parquet.schema_arrow.names:
        raise ValueError("raw Parquet row/schema mismatch")
    seen = 0
    for batch in parquet.iter_batches(batch_size=1024, columns=["original_json"]):
        for raw_json in batch.column(0).to_pylist():
            if not isinstance(raw_json, str):
                raise ValueError("raw Parquet source row is not a string")
            try:
                record = json.loads(raw_json)
            except json.JSONDecodeError as error:
                raise ValueError("raw Parquet source row is invalid JSON") from error
            if not isinstance(record, dict):
                raise ValueError("raw Parquet source row is not an object")
            seen += 1
            yield record
    if seen != RAW_ROWS:
        raise ValueError("raw Parquet iterated row count mismatch")


def build_report(source_dir: Path) -> dict[str, Any]:
    manifest, _ = _read_pinned_manifest(source_dir)
    raw_meta = _mapping(_mapping(manifest.get("parquet"), "Parquet inventory").get("raw"), "raw descriptor")
    raw_path = source_dir / raw_meta.get("path", "")
    if (
        raw_path.name != "raw.parquet"
        or raw_meta.get("rows") != RAW_ROWS
        or raw_path.stat().st_size != raw_meta.get("bytes")
        or _sha256_file(raw_path) != raw_meta.get("sha256")
    ):
        raise ValueError("pinned raw Parquet identity mismatch")
    summary = summarize_records(_iter_raw_records(raw_path))
    validate_summary_against_coverage(summary, manifest)
    return {
        "schema": "veyra.historical_pvp_raw_automation_control_cross_tab.v1",
        "source": {
            "workflowRunId": SOURCE_RUN_ID,
            "coverageManifestSha256": COVERAGE_MANIFEST_SHA256,
            "sourceArchiveSha256": SOURCE_ARCHIVE_SHA256,
            "rawParquetSha256": raw_meta["sha256"],
            "rawParquetBytes": raw_meta["bytes"],
            "rawSnapshotRows": RAW_ROWS,
        },
        "denominators": {
            "allRawSnapshots": RAW_ROWS,
            "playerPerspectiveSnapshots": summary["perspectiveCounts"]["player"],
            "spectatorPerspectiveSnapshots": summary["perspectiveCounts"]["spectator"],
        },
        "fieldDefinitions": {
            "autoPlay": "match-level auto_play boolean state",
            "partyAutoPlay": "match-level party_auto_play boolean state",
            "fastEnemyTurns": "match-level fast_enemy_turns boolean state",
            "soloControlModeState": "shape-only category; source string is withheld",
            "caravanAutoPlayState": "per-viewer caravan_auto_play state; missing differs from false",
            "fullyPlayerControlled": "separate match-level boolean contrast",
        },
        "interpretationLimits": [
            "Only same-raw-snapshot co-occurrence is measured; no turn, match, account, actor or event join is performed.",
            "Match autoplay and fast-enemy-turn settings are state observations, not evidence that the snapshot viewer set or controls them.",
            "viewer.can_toggle_auto and viewer.is_party_leader remain separate viewer fields; neither is inferred from a match-level setting.",
            "caravan_auto_play is absent on some raw rows; absence is not false.",
            "solo_control_mode is reported only as a value-shape category; its raw string value is never emitted.",
            "No field is promoted to server permission, action legality or production authority.",
        ],
        **summary,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    report = build_report(args.source_dir)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(report, ensure_ascii=True, sort_keys=True, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({
        "schema": report["schema"],
        "rawSnapshotRows": report["snapshotCount"],
        "crossTabCells": len(report["crossTab"]),
        "outputBytes": args.output.stat().st_size,
        "outputSha256": _sha256_file(args.output),
    }, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
