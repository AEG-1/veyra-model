#!/usr/bin/env python3
"""Verify and convert the pinned historical PvP NDJSON archive to Parquet."""
from __future__ import annotations
import argparse, collections, datetime as dt, hashlib, json, os, re, shutil, sys, tempfile, zipfile
from pathlib import Path
from typing import Any

PARSER_VERSION = "1.0.3"
EXPECTED_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
EXPECTED_COMPRESSED_BYTES = 502_170_934
EXPECTED_UNCOMPRESSED_BYTES = 9_995_754_059
EXPECTED_SHARDS = 20
FAMILIES = ("matches", "turns", "logs", "raw", "misc")
TYPE_FIELDS = ("record_family", "family", "record_type", "recordType", "type")
ALIASES = {
    "header": ("misc", "header"), "archive_header": ("misc", "header"),
    "match": ("matches", "match"), "matches": ("matches", "match"),
    "match_summary": ("matches", "match_summary"),
    "turn": ("turns", "turn"), "turn_snapshot": ("turns", "turn_snapshot"),
    "turn_state": ("turns", "turn_state"),
    "log": ("logs", "log"), "combat_log": ("logs", "combat_log"),
    "battle_log": ("logs", "battle_log"),
    "raw": ("raw", "raw"), "raw_state": ("raw", "raw_state"),
    "state_snapshot": ("raw", "state_snapshot"),
    "misc": ("misc", "misc"), "ancillary": ("misc", "ancillary"),
}
TIMESTAMP_PATHS = (
    "event_timestamp", "timestamp", "created_at", "captured_at", "datetime",
    "started_at", "ended_at", "date", "meta.timestamp", "header.timestamp", "match.timestamp",
    "match.created_at", "event.timestamp", "details.timestamp",
    "d.dt", "d.t", "d.datetime", "d.timestamp", "d.state.datetime",
)
TIMESTAMP_COVERAGE_PATHS = TIMESTAMP_PATHS + ("d.state.new_logs[].datetime",)
VERSION_PATHS = (
    "game_version", "version", "ver", "build_version", "client_version", "build",
    "schema_version", "meta.version", "header.version", "match.version",
    "d.game_version", "d.version", "d.ver", "d.build_version", "d.client_version", "d.state.version",
)
MATCH_MODE_PATHS = (
    "match_mode", "matchMode", "game_mode", "gameMode", "mode",
    "match.mode", "match.match_mode", "d.match.mode", "d.matchMode", "d.mode",
    "d.state.mode", "d.state.match.mode",
)
CURSOR_PATHS = (
    "since_log_id", "sinceLogId", "last_log_id", "lastLogId", "log_id", "logId",
    "cursor", "log_cursor", "logCursor", "sequence", "seq",
    "d.logId", "d.log_id", "d.sinceLogId", "d.lastLogId", "d.cursor",
    "d.state.logId", "d.state.last_log_id",
)
SOURCE_PATHS = (
    "source_path", "sourcePath", "source", "src", "path",
    "d.src", "d.source", "d.sourcePath", "d.source_path", "d.state.src",
    "d.state.source_path",
)
PERSPECTIVE_PATHS = (
    "viewer.is_spectator", "viewer.side", "viewer.can_toggle_auto",
    "viewer.is_party_leader", "viewer.role", "me.is_spectator", "me.side",
    "d.viewer.is_spectator", "d.viewer.side", "d.viewer.can_toggle_auto",
    "d.viewer.is_party_leader", "d.viewer.role", "d.me.is_spectator", "d.me.side",
    "d.state.viewer.is_spectator", "d.state.viewer.side",
    "d.state.viewer.can_toggle_auto", "d.state.viewer.is_party_leader",
    "d.state.viewer.role", "d.state.me.is_spectator", "d.state.me.side",
)
PERSPECTIVE_BOOLEAN_PATHS = (
    "viewer.is_spectator", "d.viewer.is_spectator", "d.state.viewer.is_spectator",
    "me.is_spectator", "d.me.is_spectator", "d.state.me.is_spectator",
)
PERSPECTIVE_SIDE_PATHS = (
    "viewer.side", "d.viewer.side", "d.state.viewer.side",
    "me.side", "d.me.side", "d.state.me.side",
)
PERSPECTIVE_ROLE_PATHS = tuple(path for path in PERSPECTIVE_PATHS if path.endswith(".role"))
SAFE_PERSPECTIVE_SIDE_VALUES = frozenset({
    "spectator", "attacking", "attacker", "defending", "defender",
    "enemy", "ally", "player", "self", "opponent", "party", "team",
})
SAFE_PERSPECTIVE_ROLE_VALUES = SAFE_PERSPECTIVE_SIDE_VALUES | frozenset({
    "leader", "party_leader", "team_leader", "member", "ai",
    "defense_ai", "defence_ai", "defense", "defence",
    "attacking_player", "defending_player",
})
PERSPECTIVE_VALUE_PATHS = frozenset(PERSPECTIVE_PATHS)
SAFE_VERSION_RE = re.compile(r"^v?\d{1,4}(?:\.\d{1,4}){1,3}$", re.IGNORECASE)
SAFE_MATCH_MODE_VALUES = frozenset({
    "1v1", "2v2", "3v3", "4v4", "5v5",
    "solo", "duo", "team", "party", "ranked", "casual",
    "practice", "pvp", "pve", "tournament", "arena", "custom",
})
DYNAMIC_IDENTIFIER_RE = re.compile(
    r"^(?:\d{6,}|[0-9a-fA-F-]{24,}|(?:user|account|player|enemy|ally|attacker|defender)[:_-].+|(?:match|turn|team|room|session)[:_-](?:\d{3,}|[0-9a-fA-F-]{12,}))$",
    re.IGNORECASE,
)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()

def get_path(value: Any, path: str) -> Any:
    for part in path.split("."):
        if not isinstance(value, dict) or part not in value:
            return None
        value = value[part]
    return value

def scalar(value: Any) -> str | None:
    if value is None or isinstance(value, (dict, list, bool)):
        return None
    return str(value)


def json_value_type(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, str):
        return "string"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, dict):
        return "object"
    if isinstance(value, list):
        return "array"
    return "unknown"


def json_value_text(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def get_path_observation(value: Any, path: str) -> tuple[bool, Any]:
    for part in path.split("."):
        if not isinstance(value, dict) or part not in value:
            return False, None
        value = value[part]
    return True, value


def first_path_observation(record: Any, paths: tuple[str, ...]) -> tuple[str | None, bool, Any]:
    # Precedence is based on key presence, not whether the value looks usable.
    # An explicit null/empty/false preferred field must never fall through to a
    # lower-priority field and silently change the source observation.
    for path in paths:
        present, value = get_path_observation(record, path)
        if present:
            return path, True, value
    return None, False, None


def evidence_value_state(value: Any, *, present: bool) -> str:
    if not present:
        return "absent"
    if value is None:
        return "explicit_null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, str):
        return "empty_string" if not value.strip() else "nonempty_string"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, dict):
        return "object"
    if isinstance(value, list):
        return "array"
    return "unknown"


def timestamp(raw: Any, *, present: bool | None = None) -> tuple[str | None, str]:
    if present is None:
        present = raw is not None
    if not present:
        return None, "absent"
    if raw is None:
        return None, "explicit_null"
    if isinstance(raw, bool):
        return None, "boolean_unusable"
    if isinstance(raw, str):
        if not raw.strip():
            return None, "empty_string"
        raw_text = raw
    elif isinstance(raw, (int, float)):
        raw_text = str(raw)
        if raw_text.lstrip("-+").replace(".", "", 1).isdigit():
            return None, "numeric_unit_unverified"
    else:
        return None, "non_scalar_unusable"
    try:
        value = dt.datetime.fromisoformat(raw_text.replace("Z", "+00:00"))
    except ValueError:
        if raw_text.lstrip("-+").replace(".", "", 1).isdigit():
            return None, "numeric_unit_unverified"
        return None, "unparsed"
    if value.tzinfo is None:
        return None, "timezone_naive_unverified"
    return value.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z"), "parsed_utc"

def parse_json_strict(text: str) -> Any:
    def reject_duplicate_keys(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("duplicate JSON object key: " + str(key))
            result[key] = value
        return result

    def reject_nonstandard_constant(value):
        raise ValueError("non-standard JSON constant: " + value)

    return json.loads(text, object_pairs_hook=reject_duplicate_keys,
                      parse_constant=reject_nonstandard_constant)

def safe_perspective_value_text(path: str, value: Any) -> str:
    """Serialize only known role/side enums; never echo identifiers from scalar values."""
    if isinstance(value, str):
        candidate = value.strip().lower()
        if not candidate:
            return json_value_text("")
        if path in PERSPECTIVE_SIDE_PATHS:
            allowed = SAFE_PERSPECTIVE_SIDE_VALUES
        elif path in PERSPECTIVE_ROLE_PATHS:
            allowed = SAFE_PERSPECTIVE_ROLE_VALUES
        else:
            return json_value_text("redacted_or_unrecognized")
        return json_value_text(candidate if candidate in allowed else "redacted_or_unrecognized")
    if isinstance(value, (int, float)) and not isinstance(value, bool) and value != 0:
        # Keep zero distinct, but do not publish an unexpected numeric identifier.
        return json_value_text("number_nonzero")
    return json_value_text(value)


def perspective_inventory(record: Any) -> tuple[dict[str, int], dict[str, int], dict[str, int]]:
    presence, values, types = {}, {}, {}
    for path in PERSPECTIVE_PATHS:
        present, value = get_path_observation(record, path)
        if not present:
            continue
        presence[path] = 1
        types[path + "=" + json_value_type(value)] = 1
        if value is None or isinstance(value, (str, int, float, bool)):
            values[path + "=" + safe_perspective_value_text(path, value)] = 1
    return presence, values, types


def perspective_bucket(record: Any) -> str:
    flags = set()
    for path in PERSPECTIVE_BOOLEAN_PATHS:
        present, value = get_path_observation(record, path)
        if present and isinstance(value, bool):
            flags.add(value)
    if len(flags) == 1:
        return "spectator" if True in flags else "player"
    if len(flags) > 1:
        return "unknown"
    sides = set()
    for path in PERSPECTIVE_SIDE_PATHS:
        present, value = get_path_observation(record, path)
        if present and isinstance(value, str) and value.strip():
            sides.add(value.strip().lower())
    if len(sides) != 1:
        return "unknown"
    side = next(iter(sides))
    if side == "spectator":
        return "spectator"
    if side in {"attacking", "attacker", "defending", "defender", "enemy", "ally",
                "player", "self", "opponent", "party", "team"}:
        return "player"
    return "unknown"


def context_value_label(record: Any, paths: tuple[str, ...]) -> str:
    """Return only semantic version/mode labels; arbitrary tokens never escape."""
    _, present, value = first_path_observation(record, paths)
    if not present:
        return "absent"
    if value is None:
        return "explicit_null"
    if isinstance(value, bool):
        return "boolean_true" if value else "boolean_false"
    if isinstance(value, (int, float)):
        return "number_zero" if value == 0 else "number_nonzero"
    if isinstance(value, str):
        candidate = value.strip().lower()
        if not candidate:
            return "empty_string"
        if paths == VERSION_PATHS:
            return candidate if SAFE_VERSION_RE.fullmatch(candidate) else "redacted_or_unrecognized"
        if paths == MATCH_MODE_PATHS:
            return candidate if candidate in SAFE_MATCH_MODE_VALUES else "redacted_or_unrecognized"
        return "redacted_or_unrecognized"
    return json_value_type(value) + "_unusable"


def _classify_object(record: Any) -> tuple[str, str, str]:
    if not isinstance(record, dict):
        return "misc", "non_object_json", "shape:non_object"
    for field in TYPE_FIELDS:
        value = record.get(field)
        if isinstance(value, str):
            key = value.strip().lower().replace("-", "_").replace(" ", "_")
            if key in ALIASES:
                family, kind = ALIASES[key]
                return family, kind, "explicit:" + field
    keys = set(record)
    if {"viewer", "match", "teams", "me"}.issubset(keys):
        return "raw", "raw_state", "shape:viewer_match_teams_me"
    if "details" in keys and keys.intersection(
        {"id", "log_id", "logId", "timestamp", "datetime", "created_at", "dt"}
    ):
        return "logs", "combat_log", "shape:details_with_log_identity"
    nested_turn = record.get("turn") if isinstance(record.get("turn"), dict) else {}
    if (keys.intersection({"turn_no", "turnNo"}) and keys.intersection(
        {"actor", "turn", "state", "user_id", "userId", "side", "match_id", "matchId", "id"}
    )) or (
        "turn" in keys and any(k in nested_turn for k in ("turn_no", "turnNo", "user_id", "userId", "side", "actor"))
    ):
        return "turns", "turn_snapshot", "shape:turn_snapshot"
    if ({"match_id", "matchId", "season_match", "match"} & keys) and keys.intersection(
        {"players", "result", "winner", "started_at", "ended_at", "startedAt", "endedAt"}
    ):
        return "matches", "match_summary", "shape:match_summary"
    if isinstance(record.get("header"), dict):
        return "misc", "header", "shape:header_object"
    return "misc", "unclassified", "shape:unclassified"


def classify(record: Any) -> tuple[str, str, str]:
    if not isinstance(record, dict):
        return "misc", "non_object_json", "shape:non_object"
    family, kind, method = _classify_object(record)
    if kind != "unclassified":
        return family, kind, method
    payload = record.get("d")
    if not isinstance(payload, dict):
        return family, kind, method
    state = payload.get("state")
    if isinstance(state, dict):
        state_family, _, state_method = _classify_object(state)
        if state_family == "raw":
            return "raw", "raw_state", "envelope:d.state/" + state_method
    family, kind, method = _classify_object(payload)
    if kind != "unclassified":
        return family, kind, "envelope:d/" + method
    return "misc", "unclassified_envelope", "shape:envelope_d_unclassified"


def safe_field_segment(key: Any) -> str:
    name = str(key)
    if (not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_-]{0,63}", name)
            or DYNAMIC_IDENTIFIER_RE.fullmatch(name) or "@" in name):
        return "{redacted_key}"
    return name


def field_paths(value: Any, prefix: str = "", depth: int = 0):
    if depth >= 8:
        return
    if isinstance(value, dict):
        for key in sorted(value, key=str):
            path = f"{prefix}.{safe_field_segment(key)}" if prefix else safe_field_segment(key)
            yield path
            yield from field_paths(value[key], path, depth + 1)
    elif isinstance(value, list):
        for item in value:
            yield from field_paths(item, prefix + "[]", depth + 1)


def field_value_state(value: Any) -> str:
    """Return a non-identifying state that keeps common JSON distinctions."""
    if value is None:
        return "explicit_null"
    if isinstance(value, bool):
        return "boolean_true" if value else "boolean_false"
    if isinstance(value, (int, float)):
        return "number_zero" if value == 0 else "number_nonzero"
    if isinstance(value, str):
        if value == "":
            return "empty_string"
        if not value.strip():
            return "whitespace_string"
        return "nonempty_string"
    if isinstance(value, list):
        return "empty_array" if not value else "nonempty_array"
    if isinstance(value, dict):
        return "empty_object" if not value else "nonempty_object"
    return "unknown"


def field_path_value_observations(value: Any, prefix: str = "", depth: int = 0):
    """Yield sanitized paths with raw values for in-memory state classification only."""
    if depth >= 8:
        return
    if isinstance(value, dict):
        for key in sorted(value, key=str):
            path = f"{prefix}.{safe_field_segment(key)}" if prefix else safe_field_segment(key)
            child = value[key]
            yield path, child
            if isinstance(child, (dict, list)):
                yield from field_path_value_observations(child, path, depth + 1)
    elif isinstance(value, list):
        for item in value:
            item_path = prefix + "[]"
            yield item_path, item
            if isinstance(item, (dict, list)):
                yield from field_path_value_observations(item, item_path, depth + 1)


def update_field_coverage(stats: dict[str, Any], record: Any) -> None:
    observed_paths = set()
    states_by_path = collections.defaultdict(set)
    for path, value in field_path_value_observations(record):
        observed_paths.add(path)
        states_by_path[path].add(json_value_type(value) + ":" + field_value_state(value))
    paths = set(field_paths(record)) | observed_paths
    perspective = perspective_bucket(record)
    version = context_value_label(record, VERSION_PATHS)
    mode = context_value_label(record, MATCH_MODE_PATHS)
    key = json.dumps([perspective, version, mode], separators=(",", ":"))
    context = stats["field_coverage_contexts"].get(key)
    if context is None:
        context = {
            "perspective": perspective, "version": version, "match_mode": mode,
            "rows": 0, "field_path_rows": collections.Counter(),
            "field_path_value_states": collections.defaultdict(collections.Counter),
            "timestamp_path_rows": collections.Counter(),
            "cursor_path_rows": collections.Counter(), "source_path_rows": collections.Counter(),
        }
        stats["field_coverage_contexts"][key] = context
    context["rows"] += 1
    for path in paths:
        stats["field_path_rows"][path] += 1
        context["field_path_rows"][path] += 1
    for path, states in states_by_path.items():
        for state in sorted(states):
            context["field_path_value_states"][path][state] += 1
    for counter_key, candidates in (
        ("timestamp_path_rows", TIMESTAMP_COVERAGE_PATHS),
        ("cursor_path_rows", CURSOR_PATHS),
        ("source_path_rows", SOURCE_PATHS),
    ):
        observed = sorted(paths.intersection(candidates))
        if observed:
            for path in observed:
                context[counter_key][path] += 1
        else:
            context[counter_key]["no_candidate_path"] += 1

def arrow():
    try:
        import pyarrow as pa
        import pyarrow.parquet as pq
    except ImportError as error:
        raise RuntimeError("Install requirements-historical-pvp.txt to use Parquet conversion") from error
    return pa, pq

def parquet_schema(pa):
    return pa.schema([
        ("source_archive_sha256", pa.string()), ("source_shard", pa.string()),
        ("source_line_number", pa.int64()), ("source_byte_offset", pa.int64()),
        ("family", pa.string()), ("record_kind", pa.string()),
        ("classification_method", pa.string()), ("row_sha256", pa.string()),
        ("event_timestamp_present", pa.bool_()), ("event_timestamp_raw_type", pa.string()),
        ("event_timestamp_raw_json", pa.string()), ("event_timestamp_raw", pa.string()),
        ("event_timestamp_path", pa.string()), ("event_timestamp_utc", pa.string()),
        ("timestamp_parse_status", pa.string()),
        ("version_present", pa.bool_()), ("version_raw_type", pa.string()),
        ("version_value_json", pa.string()), ("version_raw", pa.string()),
        ("version_path", pa.string()), ("original_json", pa.string()),
    ])

def _counter_cell(values: dict[str, int]) -> str:
    return "; ".join(f"{key}={count}" for key, count in sorted(values.items())) or "none"


def render_report(manifest: dict[str, Any]) -> str:
    lines = [
        "# Historical PvP corpus coverage report", "",
        f"- Archive: {manifest['archive']['filename']}",
        f"- SHA-256: {manifest['archive']['sha256']}",
        f"- CRC verified members: {manifest['archive']['crc_verified_member_count']}/{manifest['archive']['member_count']}",
        f"- NDJSON shards: {manifest['archive']['ndjson_shard_count']}",
        f"- Valid rows: {manifest['totals']['valid_rows']}",
        f"- Blank lines: {manifest['totals']['blank_lines']}",
        f"- Malformed rows: {manifest['totals']['malformed_rows']}", "",
        "## Family coverage", "",
        "| Family | Rows | UTC timestamp range | Safe version labels / states |",
        "|---|---:|---|---|",
    ]
    for family in FAMILIES:
        row = manifest["families"][family]
        span = "not available"
        if row["timestamp_utc_min"] and row["timestamp_utc_max"]:
            span = row["timestamp_utc_min"] + " — " + row["timestamp_utc_max"]
        versions = ", ".join(f"{v} ({n})" for v, n in row["versions"].items()) or "not emitted"
        lines.append(f"| {family} | {row['rows']} | {span} | {versions} |")
    lines += ["", "## Field-presence observations", "",
              "| Family | Timestamp source/type/status | Version source/type/state |",
              "|---|---|---|"]
    for family in FAMILIES:
        row = manifest["families"][family]
        timestamp_states = ", ".join(
            f"{key} ({count})" for key, count in row["timestamp_observations"].items()
        ) or "none"
        version_states = ", ".join(
            f"{key} ({count})" for key, count in row["version_observations"].items()
        ) or "none"
        lines.append(f"| {family} | {timestamp_states} | {version_states} |")
    lines += ["", "## Perspective-stratified field coverage", "",
              "Every discovered field path is counted once per source row. Context labels use safe perspective, version, and match-mode values; raw row values and identifiers are not emitted.",
              "",
              "| Family | Perspective | Version | Match mode | Rows | Field paths present (rows) | Field paths absent (rows) | Field value states (rows) | Timestamp paths (rows) | Cursor paths (rows) | Source paths (rows) |",
              "|---|---|---|---|---:|---|---|---|---|---|---|"]
    for family in FAMILIES:
        for context in manifest["families"][family]["field_path_coverage_by_context"]:
            lines.append(
                f"| {family} | {context['perspective']} | {context['version']} | {context['match_mode']} | "
                f"{context['rows']} | {_counter_cell(context['field_path_row_presence'])} | "
                f"{_counter_cell(context['field_path_absent_rows'])} | "
                f"{_counter_cell({path + ':' + state: count for path, states in context['field_path_value_states'].items() for state, count in states.items()})} | "
                f"{_counter_cell(context['timestamp_path_presence'])} | "
                f"{_counter_cell(context['cursor_path_presence'])} | "
                f"{_counter_cell(context['source_path_presence'])} |"
            )

    lines += ["", "## Perspective inventory", "",
              "| Family | Present role/side fields | Observed value types | Observed scalar values |",
              "|---|---|---|---|"]
    for family in FAMILIES:
        row = manifest["families"][family]
        present = ", ".join(f"{key} ({count})" for key, count in row["perspective_field_presence"].items()) or "none"
        types = ", ".join(f"{key} ({count})" for key, count in row["perspective_value_types"].items()) or "none"
        values = ", ".join(f"{key} ({count})" for key, count in row["perspective_value_counts"].items()) or "none"
        lines.append(f"| {family} | {present} | {types} | {values} |")
    lines += ["", "## Per-shard inventory", "",
              "| Shard | Lines | Valid | Malformed | Blank | Family counts |",
              "|---|---:|---:|---:|---:|---|"]
    for member in manifest["members"]:
        if member["ndjson"]:
            counts = ", ".join(f"{f}={member['family_counts'][f]}" for f in FAMILIES
                               if member["family_counts"][f]) or "none"
            lines.append(f"| {member['name']} | {member['line_count']} | {member['valid_rows']} | "
                         f"{member['malformed_rows']} | {member['blank_lines']} | {counts} |")
    lines += ["", "## Interpretation", "",
              "- Explicit record tags take precedence; high-specificity shapes are fallback only.",
              "- Historical {d,s} envelopes are classified from d; raw state is inspected at d.state.",
              "- Nested d.state.new_logs[] entries stay linked to the parent row and are not emitted as independent source records.",
              "- Timestamp/cursor/source path presence is descriptive and does not prove protocol semantics.",
              "- Dynamic identifier-like object keys are redacted from field-path reporting.",
              "- Per-context missing counts are computed against the union of field paths observed in that family; value-state counts are row-presence counts and may overlap for arrays with mixed item states.",
              "- Field-state reporting emits only type/state categories (including explicit null, empty, false and zero distinctions), never raw field values.",
              "- Unclassified rows remain in misc; no source row is silently dropped.",
              "- Timezone-naive and numeric timestamps are not normalized without verified semantics.",
              "- Version strings are reported as observed and are not reconciled across record families.",
              "- Malformed-line metadata omits raw line contents.", ""]
    return "\n".join(lines)

def convert_archive(archive_path: Path, output_dir: Path, *,
                    expected_sha256: str = EXPECTED_SHA256,
                    expected_compressed_bytes: int | None = EXPECTED_COMPRESSED_BYTES,
                    expected_uncompressed_bytes: int | None = EXPECTED_UNCOMPRESSED_BYTES,
                    expected_shards: int | None = EXPECTED_SHARDS,
                    batch_size: int = 5000) -> dict[str, Any]:
    archive_path, output_dir = Path(archive_path), Path(output_dir)
    if output_dir.exists():
        raise FileExistsError(f"Output already exists: {output_dir}")
    if not archive_path.is_file():
        raise FileNotFoundError(archive_path)
    if batch_size < 1:
        raise ValueError("batch_size must be >= 1")
    archive_bytes = archive_path.stat().st_size
    archive_hash = sha256_file(archive_path)
    if expected_sha256 and archive_hash.lower() != expected_sha256.lower():
        raise ValueError(f"Archive SHA-256 mismatch: expected {expected_sha256}, got {archive_hash}")
    if expected_compressed_bytes is not None and archive_bytes != expected_compressed_bytes:
        raise ValueError(f"Archive byte-size mismatch: expected {expected_compressed_bytes}, got {archive_bytes}")

    pa, pq = arrow()
    parquet_schema_value = parquet_schema(pa)
    output_dir.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f".{output_dir.name}.staging-", dir=output_dir.parent))
    writers, buffers = {}, {family: [] for family in FAMILIES}
    family_stats = {family: {"rows": 0, "kinds": collections.Counter(),
        "methods": collections.Counter(), "fields": collections.Counter(),
        "field_path_rows": collections.Counter(), "field_coverage_contexts": {},
        "perspective_fields": collections.Counter(), "perspective_values": collections.Counter(),
        "perspective_types": collections.Counter(), "versions": collections.Counter(),
        "timestamp_status": collections.Counter(), "timestamp_observations": collections.Counter(),
        "version_observations": collections.Counter(),
        "timestamp_utc_min": None, "timestamp_utc_max": None} for family in FAMILIES}
    family_counts = collections.Counter()
    members, total_valid, total_blank, total_bad, total_read = [], 0, 0, 0, 0
    bad_path = staging / "malformed_rows.jsonl"
    bad_stream = bad_path.open("w", encoding="utf-8", newline="\n")
    bad_count = 0

    def record_bad(row):
        nonlocal bad_count
        bad_stream.write(json.dumps(row, sort_keys=True, separators=(",", ":")) + "\n")
        bad_count += 1

    def flush(family):
        if buffers[family]:
            table = pa.Table.from_pylist(buffers[family], schema=parquet_schema_value)
            writers[family].write_table(table, row_group_size=len(buffers[family]))
            buffers[family].clear()

    try:
        for family in FAMILIES:
            writers[family] = pq.ParquetWriter(
                staging / f"{family}.parquet", parquet_schema_value,
                compression="zstd", compression_level=9, use_dictionary=False,
                write_statistics=True, version="2.6", data_page_version="1.0",
            )
        with zipfile.ZipFile(archive_path, "r") as archive:
            infos = sorted((i for i in archive.infolist() if not i.is_dir()), key=lambda i: i.filename)
            # ZIP permits repeated member names. Because row provenance uses
            # source_shard + line + byte offset + row hash, duplicate names
            # would make otherwise distinct source members indistinguishable.
            name_counts = collections.Counter(info.filename for info in infos)
            duplicate_names = sorted(name for name, count in name_counts.items() if count > 1)
            if duplicate_names:
                rendered = ", ".join(repr(name) for name in duplicate_names)
                raise ValueError(f"Duplicate ZIP member filenames are ambiguous: {rendered}")
            shards = [i for i in infos if i.filename.lower().endswith((".ndjson", ".jsonl"))]
            if expected_shards is not None and len(shards) != expected_shards:
                raise ValueError(f"Expected {expected_shards} NDJSON shards, found {len(shards)}")
            declared_uncompressed = sum(i.file_size for i in infos)
            if expected_uncompressed_bytes is not None and declared_uncompressed != expected_uncompressed_bytes:
                raise ValueError(f"Uncompressed-size mismatch: expected {expected_uncompressed_bytes}, got {declared_uncompressed}")

            for info in infos:
                is_ndjson = info.filename.lower().endswith((".ndjson", ".jsonl"))
                member = {"name": info.filename, "compressed_bytes": info.compress_size,
                    "uncompressed_bytes": info.file_size, "crc32": f"{info.CRC:08x}",
                    "ndjson": is_ndjson, "line_count": 0, "valid_rows": 0,
                    "blank_lines": 0, "malformed_rows": 0,
                    "family_counts": {f: 0 for f in FAMILIES}, "bytes_read": 0,
                    "crc_verified": False}
                with archive.open(info, "r") as stream:
                    if is_ndjson:
                        line_no = offset = 0
                        while True:
                            raw_with_ending = stream.readline()
                            if not raw_with_ending:
                                break
                            line_no += 1
                            line_offset = offset
                            offset += len(raw_with_ending)
                            raw = raw_with_ending.rstrip(b"\r\n")
                            if not raw.strip():
                                member["blank_lines"] += 1
                                continue
                            try:
                                text_value = raw.decode("utf-8", errors="strict")
                                record = parse_json_strict(text_value)
                            except UnicodeDecodeError as error:
                                record_bad({"source_shard": info.filename, "source_line_number": line_no,
                                    "source_byte_offset": line_offset, "raw_bytes": len(raw),
                                    "raw_sha256": hashlib.sha256(raw).hexdigest(),
                                    "error_code": "invalid_utf8", "error": str(error)})
                                member["malformed_rows"] += 1
                                total_bad += 1
                                continue
                            except ValueError as error:
                                error_message = getattr(error, "msg", str(error))
                                error_column = getattr(error, "colno", None)
                                detail = f"{error_message} at column {error_column}" if error_column else error_message
                                code = "ambiguous_json_object" if error_message.startswith("duplicate JSON object key") else "invalid_json"
                                record_bad({"source_shard": info.filename, "source_line_number": line_no,
                                    "source_byte_offset": line_offset, "raw_bytes": len(raw),
                                    "raw_sha256": hashlib.sha256(raw).hexdigest(),
                                    "error_code": code, "error": detail})
                                member["malformed_rows"] += 1
                                total_bad += 1
                                continue

                            family, kind, method = classify(record)
                            ts_path, ts_present, ts_value = first_path_observation(record, TIMESTAMP_PATHS)
                            ts_raw = scalar(ts_value) if ts_present else None
                            ts_raw_type = json_value_type(ts_value) if ts_present else "missing"
                            ts_raw_json = json_value_text(ts_value) if ts_present else None
                            ts_utc, ts_status = timestamp(ts_value, present=ts_present)
                            version_path, version_present, version_value = first_path_observation(record, VERSION_PATHS)
                            version = scalar(version_value) if version_present else None
                            version_raw_type = json_value_type(version_value) if version_present else "missing"
                            version_value_json = json_value_text(version_value) if version_present else None
                            row = {
                                "source_archive_sha256": archive_hash, "source_shard": info.filename,
                                "source_line_number": line_no, "source_byte_offset": line_offset,
                                "family": family, "record_kind": kind, "classification_method": method,
                                "row_sha256": hashlib.sha256(raw).hexdigest(),
                                "event_timestamp_present": ts_present, "event_timestamp_raw_type": ts_raw_type,
                                "event_timestamp_raw_json": ts_raw_json, "event_timestamp_raw": ts_raw,
                                "event_timestamp_path": ts_path, "event_timestamp_utc": ts_utc,
                                "timestamp_parse_status": ts_status,
                                "version_present": version_present, "version_raw_type": version_raw_type,
                                "version_value_json": version_value_json, "version_raw": version,
                                "version_path": version_path, "original_json": text_value,
                            }
                            buffers[family].append(row)
                            stats = family_stats[family]
                            stats["rows"] += 1
                            stats["kinds"][kind] += 1
                            stats["methods"][method] += 1
                            for path in field_paths(record):
                                stats["fields"][path] += 1
                            update_field_coverage(stats, record)
                            perspective_presence, perspective_values, perspective_types = perspective_inventory(record)
                            for path in perspective_presence:
                                stats["perspective_fields"][path] += 1
                            for value_key in perspective_values:
                                stats["perspective_values"][value_key] += 1
                            for type_key in perspective_types:
                                stats["perspective_types"][type_key] += 1
                            if version_present:
                                # Aggregates expose only a strict semantic version label
                                # or a safe state bucket, never the raw source token.
                                stats["versions"][context_value_label(record, VERSION_PATHS)] += 1
                            stats["timestamp_status"][ts_status] += 1
                            ts_state = evidence_value_state(ts_value, present=ts_present)
                            version_state = evidence_value_state(version_value, present=version_present)
                            stats["timestamp_observations"][
                                f"{ts_path or 'none'}:{ts_raw_type}:{ts_state}:{ts_status}"
                            ] += 1
                            stats["version_observations"][
                                f"{version_path or 'none'}:{version_raw_type}:{version_state}"
                            ] += 1
                            if ts_utc:
                                if stats["timestamp_utc_min"] is None or ts_utc < stats["timestamp_utc_min"]:
                                    stats["timestamp_utc_min"] = ts_utc
                                if stats["timestamp_utc_max"] is None or ts_utc > stats["timestamp_utc_max"]:
                                    stats["timestamp_utc_max"] = ts_utc
                            family_counts[family] += 1
                            member["family_counts"][family] += 1
                            member["valid_rows"] += 1
                            total_valid += 1
                            if len(buffers[family]) >= batch_size:
                                flush(family)
                        member["line_count"] = line_no
                        member["bytes_read"] = offset
                    else:
                        while True:
                            chunk = stream.read(8 * 1024 * 1024)
                            if not chunk:
                                break
                            member["bytes_read"] += len(chunk)
                if member["bytes_read"] != info.file_size:
                    raise IOError(f"Member size mismatch for {info.filename}")
                member["crc_verified"] = True
                total_read += member["bytes_read"]
                total_blank += member["blank_lines"]
                members.append(member)

        for family in FAMILIES:
            flush(family)
            writers[family].close()
        writers.clear()
        if total_read != declared_uncompressed:
            raise IOError(f"Read {total_read} uncompressed bytes; ZIP declares {declared_uncompressed}")
        if expected_uncompressed_bytes is not None and total_read != expected_uncompressed_bytes:
            raise IOError("Actual uncompressed byte count does not match pinned archive identity")

        bad_stream.close()
        parquet = {}
        for family in FAMILIES:
            path = staging / f"{family}.parquet"
            parquet[family] = {"path": path.name, "rows": family_counts[family],
                "bytes": path.stat().st_size, "sha256": sha256_file(path), "compression": "ZSTD"}
        family_manifest = {}
        for family in FAMILIES:
            stats = family_stats[family]
            family_manifest[family] = {
                "rows": stats["rows"], "record_kinds": dict(sorted(stats["kinds"].items())),
                "classification_methods": dict(sorted(stats["methods"].items())),
                "field_path_occurrences": dict(sorted(stats["fields"].items())),
                "field_path_row_presence": dict(sorted(stats["field_path_rows"].items())),
                "field_path_coverage_by_context": [
                    {
                        "perspective": context["perspective"],
                        "version": context["version"],
                        "match_mode": context["match_mode"],
                        "rows": context["rows"],
                        "field_path_row_presence": dict(sorted(context["field_path_rows"].items())),
                        "field_path_absent_rows": {
                            path: context["rows"] - context["field_path_rows"].get(path, 0)
                            for path in sorted(stats["field_path_rows"])
                            if context["rows"] > context["field_path_rows"].get(path, 0)
                        },
                        "field_path_value_states": {
                            path: dict(sorted(states.items()))
                            for path, states in sorted(context["field_path_value_states"].items())
                        },
                        "timestamp_path_presence": dict(sorted(context["timestamp_path_rows"].items())),
                        "cursor_path_presence": dict(sorted(context["cursor_path_rows"].items())),
                        "source_path_presence": dict(sorted(context["source_path_rows"].items())),
                    }
                    for context in sorted(
                        stats["field_coverage_contexts"].values(),
                        key=lambda item: (item["perspective"], item["version"], item["match_mode"]),
                    )
                ],
                "perspective_field_presence": dict(sorted(stats["perspective_fields"].items())),
                "perspective_value_counts": dict(sorted(stats["perspective_values"].items())),
                "perspective_value_types": dict(sorted(stats["perspective_types"].items())),
                "versions": dict(sorted(stats["versions"].items())),
                "version_observations": dict(sorted(stats["version_observations"].items())),
                "timestamp_parse_status": dict(sorted(stats["timestamp_status"].items())),
                "timestamp_observations": dict(sorted(stats["timestamp_observations"].items())),
                "timestamp_utc_min": stats["timestamp_utc_min"],
                "timestamp_utc_max": stats["timestamp_utc_max"],
            }
        manifest = {
            "schema": "veyra.historical_pvp_corpus_manifest.v1",
            "parser": {"name": "veyra-historical-pvp-corpus-converter", "version": PARSER_VERSION,
                "python_version": sys.version.split()[0], "pyarrow_version": pa.__version__,
                "parquet_compression": "ZSTD", "parquet_compression_level": 9,
                "row_hash_definition": "SHA-256 of UTF-8 source line bytes after removing CR/LF terminators"},
            "archive": {"filename": archive_path.name, "sha256": archive_hash,
                "compressed_bytes": archive_bytes, "declared_uncompressed_bytes": declared_uncompressed,
                "actual_uncompressed_bytes_read": total_read,
                "ndjson_shard_count": len(shards), "member_count": len(members),
                "crc_verified": all(m["crc_verified"] for m in members),
                "crc_verified_member_count": sum(m["crc_verified"] for m in members)},
            "totals": {"valid_rows": total_valid, "blank_lines": total_blank,
                "malformed_rows": total_bad, "family_counts": {f: family_counts[f] for f in FAMILIES}},
            "families": family_manifest, "members": members, "parquet": parquet,
            "malformed_rows_file": {"path": bad_path.name, "rows": bad_count,
                "contains_raw_line_content": False, "sha256": sha256_file(bad_path)},
        }
        report_path = staging / "coverage_report.md"
        report_path.write_text(render_report(manifest), encoding="utf-8")
        manifest["coverage_report"] = {"path": report_path.name, "sha256": sha256_file(report_path)}
        (staging / "manifest.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        os.replace(staging, output_dir)
        return manifest
    except Exception:
        try:
            bad_stream.close()
        except Exception:
            pass
        for writer in writers.values():
            try:
                writer.close()
            except Exception:
                pass
        shutil.rmtree(staging, ignore_errors=True)
        raise

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--batch-size", type=int, default=5000)
    args = parser.parse_args()
    # The public CLI is pinned to the owner-attested archive identity. Tests may
    # pass fixture identities to convert_archive directly; operators cannot
    # relabel a different archive as the original through CLI flags.
    result = convert_archive(args.archive, args.output, batch_size=args.batch_size)
    print(json.dumps({"archive_sha256": result["archive"]["sha256"],
        "valid_rows": result["totals"]["valid_rows"], "malformed_rows": result["totals"]["malformed_rows"],
        "family_counts": result["totals"]["family_counts"], "output": str(args.output)}, indent=2))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
