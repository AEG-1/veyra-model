#!/usr/bin/env python3
"""Measure the pinned historical PvP converter without changing its semantics."""
from __future__ import annotations

import argparse
import cProfile
import functools
import io
import json
import os
import platform
import pstats
import resource
import sys
import threading
import time
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / "scripts" / "historical_pvp_corpus" / "convert.py"
METRICS: dict[str, dict[str, float | int]] = defaultdict(
    lambda: {"calls": 0, "seconds": 0.0}
)


def load_converter():
    import importlib.util

    spec = importlib.util.spec_from_file_location("veyra_profiled_converter", MODULE_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot import converter from {MODULE_PATH}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def record(name: str, elapsed: float) -> None:
    item = METRICS[name]
    item["calls"] = int(item["calls"]) + 1
    item["seconds"] = float(item["seconds"]) + elapsed


def time_call(name: str, function: Callable[..., Any], *args: Any, **kwargs: Any):
    started = time.perf_counter()
    try:
        return function(*args, **kwargs)
    finally:
        record(name, time.perf_counter() - started)


def time_function(module, function_name: str, metric_name: str) -> None:
    original = getattr(module, function_name)

    @functools.wraps(original)
    def wrapped(*args, **kwargs):
        return time_call(metric_name, original, *args, **kwargs)

    setattr(module, function_name, wrapped)


def install_field_path_timer(module) -> None:
    original = module.field_paths
    local = threading.local()

    @functools.wraps(original)
    def wrapped(*args, **kwargs):
        depth = getattr(local, "depth", 0)
        outermost = depth == 0
        started = time.perf_counter() if outermost else 0.0
        local.depth = depth + 1
        try:
            yield from original(*args, **kwargs)
        finally:
            local.depth = depth
            if outermost:
                record("field_path_traversal", time.perf_counter() - started)

    module.field_paths = wrapped


class TimedZipReader:
    """Measure member reads, including decompression and CRC work."""

    def __init__(self, stream):
        self._stream = stream

    def read(self, *args, **kwargs):
        return time_call("zip_member_stream_read", self._stream.read, *args, **kwargs)

    def readline(self, *args, **kwargs):
        return time_call("zip_member_stream_readline", self._stream.readline, *args, **kwargs)

    def __enter__(self):
        self._stream.__enter__()
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return self._stream.__exit__(exc_type, exc_value, traceback)

    def __getattr__(self, name):
        return getattr(self._stream, name)


def install_zip_reader_timer() -> None:
    original_open = zipfile.ZipFile.open

    @functools.wraps(original_open)
    def timed_open(self, *args, **kwargs):
        return TimedZipReader(original_open(self, *args, **kwargs))

    zipfile.ZipFile.open = timed_open


class TimedWriter:
    def __init__(self, writer):
        self._writer = writer

    def write_table(self, *args, **kwargs):
        return time_call("parquet_write_table_and_compress", self._writer.write_table, *args, **kwargs)

    def close(self):
        return time_call("parquet_writer_close", self._writer.close)

    def __getattr__(self, name):
        return getattr(self._writer, name)


def install_arrow_timers(module) -> None:
    original_arrow = module.arrow

    def timed_arrow():
        pa, pq = original_arrow()

        class TimedTable:
            @staticmethod
            def from_pylist(*args, **kwargs):
                return time_call(
                    "arrow_table_from_pylist",
                    pa.Table.from_pylist,
                    *args,
                    **kwargs,
                )

        class PAProxy:
            def __getattr__(self, name):
                if name == "Table":
                    return TimedTable
                return getattr(pa, name)

        class PQProxy:
            def __getattr__(self, name):
                if name == "ParquetWriter":
                    def create_writer(*args, **kwargs):
                        writer = time_call("parquet_writer_open", pq.ParquetWriter, *args, **kwargs)
                        return TimedWriter(writer)
                    return create_writer
                return getattr(pq, name)

        return PAProxy(), PQProxy()

    module.arrow = timed_arrow


def install_timers(module) -> None:
    # Wrappers only observe elapsed time; arguments and results pass through unchanged.
    for function_name, metric_name in (
        ("parse_json_strict", "strict_json_decode_and_validation"),
        ("classify", "family_classification"),
        ("first_path_observation", "timestamp_version_path_lookup"),
        ("timestamp", "timestamp_normalization"),
        ("perspective_inventory", "configured_perspective_inventory"),
    ):
        time_function(module, function_name, metric_name)
    install_field_path_timer(module)
    install_zip_reader_timer()
    install_arrow_timers(module)


def write_outputs(
    profile_dir: Path,
    profiler: cProfile.Profile,
    manifest: dict[str, Any],
    wall_seconds: float,
    cpu_seconds: float,
    peak_rss_kib: int,
    archive_path: Path,
    output_dir: Path,
) -> None:
    profile_dir.mkdir(parents=True, exist_ok=True)
    stats_stream = io.StringIO()
    stats = pstats.Stats(profiler, stream=stats_stream).strip_dirs().sort_stats("cumulative")
    stats.print_stats(50)
    (profile_dir / "cprofile_top.txt").write_text(stats_stream.getvalue(), encoding="utf-8")
    profiler.dump_stats(profile_dir / "conversion.prof")

    expanded = int(manifest["archive"]["actual_uncompressed_bytes_read"])
    rows = int(manifest["totals"]["valid_rows"])
    stage_rows = []
    for name, item in sorted(METRICS.items(), key=lambda pair: -float(pair[1]["seconds"])):
        seconds = float(item["seconds"])
        stage_rows.append({
            "stage": name,
            "calls": int(item["calls"]),
            "seconds": round(seconds, 6),
            "percent_of_conversion_wall": round(seconds / wall_seconds * 100, 3) if wall_seconds else 0,
        })

    tracked_seconds = sum(row["seconds"] for row in stage_rows)
    manifest_path = output_dir / "manifest.json"
    import hashlib
    manifest_sha = hashlib.sha256(manifest_path.read_bytes()).hexdigest()
    report_data = {
        "profile_schema": "veyra.historical_pvp_conversion_profile.v1",
        "parser_version": manifest["parser"]["version"],
        "environment": {
            "python": sys.version.split()[0],
            "pyarrow": manifest["parser"]["pyarrow_version"],
            "platform": platform.platform(),
            "logical_cpu_count": os.cpu_count(),
        },
        "source": {
            "filename": archive_path.name,
            "sha256": manifest["archive"]["sha256"],
            "compressed_bytes": manifest["archive"]["compressed_bytes"],
            "expanded_bytes_read": expanded,
            "crc_verified_members": manifest["archive"]["crc_verified_member_count"],
            "member_count": manifest["archive"]["member_count"],
            "ndjson_shards": manifest["archive"]["ndjson_shard_count"],
        },
        "conversion": {
            "wall_seconds": round(wall_seconds, 6),
            "process_cpu_seconds": round(cpu_seconds, 6),
            "cpu_cores_equivalent": round(cpu_seconds / wall_seconds, 4) if wall_seconds else 0,
            "peak_rss_kib": peak_rss_kib,
            "peak_rss_gib": round(peak_rss_kib / (1024 * 1024), 4),
            "expanded_mib_per_second_end_to_end": round(expanded / (1024 * 1024) / wall_seconds, 4) if wall_seconds else 0,
            "rows_per_second": round(rows / wall_seconds, 2) if wall_seconds else 0,
            "valid_rows": rows,
            "blank_lines": manifest["totals"]["blank_lines"],
            "malformed_rows": manifest["totals"]["malformed_rows"],
            "family_counts": manifest["totals"]["family_counts"],
            "tracked_stage_seconds_sum": round(tracked_seconds, 6),
            "unattributed_seconds_estimate": round(max(0, wall_seconds - tracked_seconds), 6),
        },
        "stages": stage_rows,
        "parquet": manifest["parquet"],
        "malformed_rows_sha256": manifest["malformed_rows_file"]["sha256"],
        "manifest_sha256": manifest_sha,
        "notes": [
            "Runtime wrappers only observe elapsed time; converter source and semantics are unchanged.",
            "ZIP stream timers include decompression and CRC verification performed while reading members.",
            "Strict JSON timing includes object construction and duplicate-key validation; UTF-8 decoding is outside that wrapper.",
            "Arrow table construction and Parquet write/compression are timed separately.",
            "cProfile adds instrumentation overhead; compare its wall time with the uninstrumented baseline and use stage proportions as a profiling estimate.",
            "No raw records, account identifiers, or row samples are emitted in this report.",
        ],
    }
    (profile_dir / "profile.json").write_text(
        json.dumps(report_data, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )

    lines = [
        "# Historical PvP converter performance profile",
        "",
        f"- Parser version: {report_data['parser_version']}",
        f"- Source SHA-256: {report_data['source']['sha256']}",
        f"- Expanded bytes: {expanded:,}",
        f"- CRC-verified ZIP members: {report_data['source']['crc_verified_members']}/{report_data['source']['member_count']}",
        f"- NDJSON shards: {report_data['source']['ndjson_shards']}",
        f"- Rows: {rows:,}; malformed: {report_data['conversion']['malformed_rows']:,}; blank: {report_data['conversion']['blank_lines']:,}",
        f"- Conversion wall: {wall_seconds:.2f}s",
        f"- Process CPU: {cpu_seconds:.2f}s ({report_data['conversion']['cpu_cores_equivalent']:.2f} core-equivalents)",
        f"- Peak RSS: {report_data['conversion']['peak_rss_gib']:.2f} GiB",
        f"- Throughput: {report_data['conversion']['expanded_mib_per_second_end_to_end']:.2f} expanded MiB/s; {report_data['conversion']['rows_per_second']:,.0f} rows/s",
        "",
        "## Timed stages",
        "",
        "| Stage | Calls | Seconds | % of conversion wall |",
        "|---|---:|---:|---:|",
    ]
    for row in stage_rows:
        lines.append(
            f"| {row['stage']} | {row['calls']:,} | {row['seconds']:.2f} | {row['percent_of_conversion_wall']:.1f}% |"
        )
    lines += [
        "",
        f"- Tracked stage sum: {tracked_seconds:.2f}s",
        f"- Unattributed residual estimate: {max(0, wall_seconds - tracked_seconds):.2f}s",
        "",
        "## Parquet outputs",
        "",
        "| Family | Rows | Bytes | SHA-256 |",
        "|---|---:|---:|---|",
    ]
    for family, details in manifest["parquet"].items():
        lines.append(
            f"| {family} | {details['rows']:,} | {details['bytes']:,} | {details['sha256']} |"
        )
    lines += [
        "",
        "## Interpretation boundary",
        "",
        "This profiles the exact converter revision without validating its classification correctness. The first full-corpus run routed all rows to misc; classifier repair is tracked separately. No optimization is proposed or applied by this harness.",
        "",
        "cProfile top functions are in cprofile_top.txt; raw cProfile data is in conversion.prof.",
        "",
    ]
    (profile_dir / "profile_report.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--profile-output", required=True, type=Path)
    args = parser.parse_args()

    module = load_converter()
    install_timers(module)
    profiler = cProfile.Profile()
    cpu_start = time.process_time()
    wall_start = time.perf_counter()
    profiler.enable()
    manifest = module.convert_archive(args.archive, args.output)
    profiler.disable()
    wall_seconds = time.perf_counter() - wall_start
    cpu_seconds = time.process_time() - cpu_start
    peak_rss_kib = int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
    write_outputs(
        args.profile_output,
        profiler,
        manifest,
        wall_seconds,
        cpu_seconds,
        peak_rss_kib,
        args.archive,
        args.output,
    )
    print((args.profile_output / "profile_report.md").read_text(encoding="utf-8"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
