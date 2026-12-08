#!/usr/bin/env python3
"""Build an aggregate-only same-row cross-tab of historical viewer flags.

The source Parquet file is read only on an ephemeral GitHub Actions runner.
This module never serializes source rows or any identity-bearing fields.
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
EXPECTED_STATES = {
    "player": {
        "is_spectator": {"boolean:boolean_false": 56},
        "is_party_leader": {"boolean:boolean_false": 37, "boolean:boolean_true": 19},
        "can_act": {"boolean:boolean_false": 55, "boolean:boolean_true": 1},
        "can_toggle_auto": {"boolean:boolean_false": 55, "boolean:boolean_true": 1},
        "side": {"string:nonempty_string": 56},
    },
    "spectator": {
        "is_spectator": {"boolean:boolean_true": 42_240},
        "is_party_leader": {"boolean:boolean_false": 39_502, "boolean:boolean_true": 2_738},
        "can_act": {"boolean:boolean_false": 42_240},
        "can_toggle_auto": {"boolean:boolean_false": 42_240},
        "side": {"string:nonempty_string": 42_240},
    },
}


def _required_mapping(value: Any, label: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError(f"{label} must be an object")
    return value


def _required_bool(value: Any, label: str) -> bool:
    if type(value) is not bool:
        raise ValueError(f"{label} must be an explicit boolean")
    return value


def _viewer_fields(record: dict[str, Any]) -> tuple[bool, bool, bool, bool, str]:
    data = _required_mapping(record.get("d"), "record data")
    state = _required_mapping(data.get("state"), "state")
    viewer = _required_mapping(state.get("viewer"), "viewer")
    spectator = _required_bool(viewer.get("is_spectator"), "is_spectator")
    leader = _required_bool(viewer.get("is_party_leader"), "is_party_leader")
    can_act = _required_bool(viewer.get("can_act"), "can_act")
    can_toggle_auto = _required_bool(viewer.get("can_toggle_auto"), "can_toggle_auto")
    raw_side = viewer.get("side")
    if not isinstance(raw_side, str) or not raw_side:
        raise ValueError("viewer side must be a nonempty string")
    # Do not pass through arbitrary source strings into the report.
    side = raw_side if raw_side in SIDE_LABELS else "other"
    return spectator, leader, can_act, can_toggle_auto, side


def summarize_records(records: Iterable[dict[str, Any]]) -> dict[str, Any]:
    """Return deterministic count-only tables from raw-state viewer records."""
    context_totals: Counter[str] = Counter()
    side_totals: Counter[tuple[str, str]] = Counter()
    permission_tuples: Counter[tuple[str, str, bool, bool, bool]] = Counter()

    for record in records:
        spectator, leader, can_act, can_toggle_auto, side = _viewer_fields(record)
        context = "spectator" if spectator else "player"
        context_totals[context] += 1
        side_totals[(context, side)] += 1
        permission_tuples[(context, side, leader, can_act, can_toggle_auto)] += 1

    by_context_and_side = [
        {"perspective": context, "viewerSide": side, "snapshots": count}
        for (context, side), count in sorted(side_totals.items())
    ]
    permission_rows = [
        {
            "perspective": context,
            "viewerSide": side,
            "isPartyLeader": leader,
            "canAct": can_act,
            "canToggleAuto": can_toggle_auto,
            "snapshots": count,
        }
        for (context, side, leader, can_act, can_toggle_auto), count
        in sorted(permission_tuples.items())
    ]
    return {
        "snapshotCount": sum(context_totals.values()),
        "perspectiveCounts": {
            key: context_totals.get(key, 0) for key in ("player", "spectator")
        },
        "byPerspectiveAndSide": by_context_and_side,
        "permissionTuples": permission_rows,
    }



def validate_summary_against_coverage(
    summary: dict[str, Any], manifest: dict[str, Any]
) -> None:
    """Cross-check aggregate output against independently pinned marginal receipts."""
    if summary["snapshotCount"] != RAW_ROWS:
        raise ValueError("raw snapshot denominator mismatch")
    if summary["perspectiveCounts"] != EXPECTED_CONTEXT_ROWS:
        raise ValueError("player/spectator perspective denominators mismatch")

    raw = _required_mapping(manifest.get("families", {}).get("raw"), "raw family")
    if raw.get("rows") != RAW_ROWS:
        raise ValueError("coverage manifest raw row denominator mismatch")
    contexts = {
        item.get("perspective"): item
        for item in raw.get("field_path_coverage_by_context", [])
        if isinstance(item, dict)
    }
    for perspective, expected_rows in EXPECTED_CONTEXT_ROWS.items():
        context = contexts.get(perspective)
        if not isinstance(context, dict) or context.get("rows") != expected_rows:
            raise ValueError(f"coverage manifest {perspective} denominator mismatch")
        for field, expected in EXPECTED_STATES[perspective].items():
            path = f"d.state.viewer.{field}"
            actual = context.get("field_path_value_states", {}).get(path)
            if actual != expected:
                raise ValueError(f"coverage marginal mismatch for {perspective}.{field}")
            if context.get("field_path_row_presence", {}).get(path) != expected_rows:
                raise ValueError(f"coverage presence mismatch for {perspective}.{field}")

    # The pinned coverage receipt establishes that side is a nonempty string,
    # not its value distribution. Reconcile only per-perspective row totals;
    # never assert an unsupported side histogram.
    side_rows_by_context: Counter[str] = Counter()
    for row in summary["byPerspectiveAndSide"]:
        side_rows_by_context[row["perspective"]] += row["snapshots"]
    if dict(side_rows_by_context) != EXPECTED_CONTEXT_ROWS:
        raise ValueError("viewer-side perspective totals mismatch raw denominators")

    # Recompute the three permission marginals from the joint table. This is the
    # critical integrity check: the tuples must reconstruct the published
    # marginals while preserving their within-row combinations.
    tuple_rows = summary["permissionTuples"]
    for perspective, expected in EXPECTED_STATES.items():
        rows = [row for row in tuple_rows if row["perspective"] == perspective]
        for field, output_field in (
            ("is_party_leader", "isPartyLeader"),
            ("can_act", "canAct"),
            ("can_toggle_auto", "canToggleAuto"),
        ):
            observed = {
                f"boolean:boolean_{str(value).lower()}": sum(
                    row["snapshots"] for row in rows if row[output_field] is value
                )
                for value in (False, True)
            }
            observed = {key: value for key, value in observed.items() if value}
            if observed != expected[field]:
                raise ValueError(f"joint table does not reconcile {perspective}.{field}")


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _find_single(root: Path, name: str) -> Path:
    matches = sorted(path for path in root.rglob(name) if path.is_file())
    if len(matches) != 1:
        raise ValueError(f"expected exactly one {name} under input directory")
    return matches[0]


def _load_pinned_manifest(coverage_dir: Path) -> tuple[dict[str, Any], Path]:
    manifest_path = _find_single(coverage_dir, "manifest.json")
    actual_sha = _sha256_file(manifest_path)
    if actual_sha != COVERAGE_MANIFEST_SHA256:
        raise ValueError("coverage manifest digest mismatch")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("schema") != "veyra.historical_pvp_corpus_manifest.v1":
        raise ValueError("unexpected coverage manifest schema")
    if manifest.get("parser", {}).get("version") != "1.0.3":
        raise ValueError("unexpected pinned parser version")
    if manifest.get("archive", {}).get("sha256") != SOURCE_ARCHIVE_SHA256:
        raise ValueError("source archive identity mismatch")
    parquet = _required_mapping(manifest.get("parquet"), "Parquet inventory")
    raw_meta = _required_mapping(parquet.get("raw"), "raw Parquet descriptor")
    digest = raw_meta.get("sha256")
    byte_count = raw_meta.get("bytes")
    if (
        raw_meta.get("path") != "raw.parquet"
        or raw_meta.get("rows") != RAW_ROWS
        or type(byte_count) is not int
        or byte_count <= 0
        or not isinstance(digest, str)
        or len(digest) != 64
        or any(character not in "0123456789abcdef" for character in digest)
    ):
        raise ValueError("pinned raw Parquet identity metadata is invalid")
    return manifest, manifest_path


def _iter_raw_records(raw_path: Path) -> Iterator[dict[str, Any]]:
    try:
        import pyarrow.parquet as pq
    except ImportError as error:
        raise RuntimeError("pyarrow==18.1.0 is required for the pinned Parquet read") from error
    parquet = pq.ParquetFile(raw_path)
    if parquet.metadata.num_rows != RAW_ROWS:
        raise ValueError("raw Parquet row count mismatch")
    if "original_json" not in parquet.schema_arrow.names:
        raise ValueError("raw Parquet original_json column is missing")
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


def build_report(source_dir: Path, coverage_dir: Path) -> dict[str, Any]:
    manifest, _ = _load_pinned_manifest(coverage_dir)
    raw_meta = manifest["parquet"]["raw"]
    raw_path = _find_single(source_dir, "raw.parquet")
    if raw_path.stat().st_size != raw_meta["bytes"]:
        raise ValueError("raw Parquet byte size mismatch")
    if _sha256_file(raw_path) != raw_meta["sha256"]:
        raise ValueError("raw Parquet digest mismatch")

    summary = summarize_records(_iter_raw_records(raw_path))
    validate_summary_against_coverage(summary, manifest)
    return {
        "schema": "veyra.historical_pvp_viewer_permission_cross_tab.v1",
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
            "playerPerspectiveSnapshots": EXPECTED_CONTEXT_ROWS["player"],
            "spectatorPerspectiveSnapshots": EXPECTED_CONTEXT_ROWS["spectator"],
        },
        "classification": {
            "perspective": "derived solely from the same row's is_spectator boolean",
            "viewerSide": "allow-listed as ally/enemy/spectator; other values are counted only as other",
            "unit": "raw snapshot rows, not unique users, accounts, matches, turns or events",
        },
        **summary,
        "interpretationLimits": [
            "Same-row co-occurrence is measured only among fields in each raw snapshot.",
            "No match, turn, account, roster-unit or standalone-log join is performed.",
            "is_party_leader, can_act and can_toggle_auto remain distinct source observations, not authenticated identity or server permission.",
            "The raw viewer flags do not prove current-client behavior or authorize an action.",
            "Only aggregate counts and pinned source digests are emitted; source rows and identity values are never serialized.",
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", required=True, type=Path)
    parser.add_argument("--coverage-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    report = build_report(args.source_dir, args.coverage_dir)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(report, ensure_ascii=True, sort_keys=True, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({
        "schema": report["schema"],
        "rawSnapshotRows": report["snapshotCount"],
        "playerPerspectiveSnapshots": report["perspectiveCounts"]["player"],
        "spectatorPerspectiveSnapshots": report["perspectiveCounts"]["spectator"],
        "permissionTupleCells": len(report["permissionTuples"]),
        "outputBytes": args.output.stat().st_size,
        "outputSha256": _sha256_file(args.output),
    }, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
