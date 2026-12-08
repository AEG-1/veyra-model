#!/usr/bin/env python3
from __future__ import annotations
import argparse, json, math, sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable
try:
    from .audit_raw_privacy import PINNED_ARCHIVE_SHA256, PINNED_MANIFEST_SHA256, PINNED_SOURCE_HEAD_SHA, PINNED_SOURCE_RUN_ID, sha256_file
except ImportError:
    from audit_raw_privacy import PINNED_ARCHIVE_SHA256, PINNED_MANIFEST_SHA256, PINNED_SOURCE_HEAD_SHA, PINNED_SOURCE_RUN_ID, sha256_file

SCHEMA = "veyra.historical_pvp_turns_same_row_control.v1"
FAMILY = "turns"
EXPECTED_ROWS = 492_520
ORIGINAL_JSON_COLUMN = "original_json"
ALLOWED_SIDES = frozenset(("ally", "enemy"))
MALFORMED_CONSTANT = object()

class TurnsCrossTabError(ValueError):
    pass

def _parse_constant(_value: str) -> object:
    return MALFORMED_CONSTANT

def _own(mapping: Any, key: str) -> tuple[bool, Any]:
    return (True, mapping[key]) if isinstance(mapping, dict) and key in mapping else (False, None)

def _path(record: dict[str, Any], dotted: str) -> tuple[bool, Any]:
    current: Any = record
    for part in dotted.split("."):
        present, current = _own(current, part)
        if not present:
            return False, None
    return True, current

def _number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)

def _finite(value: Any) -> bool:
    return _number(value) and not (isinstance(value, float) and not math.isfinite(value))

def _boolean_state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if value is True: return "boolean_true"
    if value is False: return "boolean_false"
    return "malformed_type"

def _string_state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if not isinstance(value, str): return "malformed_type"
    return "empty_string" if not value.strip() else "nonempty_string"

def _number_state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if not _number(value): return "malformed_type"
    if isinstance(value, float) and not math.isfinite(value): return "malformed_number"
    if value == 0: return "number_zero"
    return "number_positive" if value > 0 else "number_negative"

def _array_state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if not isinstance(value, list): return "malformed_type"
    return "empty_array" if not value else "nonempty_array"

def _side_state(present: bool, value: Any) -> str:
    if not present: return "missing"
    if value is None: return "null"
    if not isinstance(value, str): return "malformed_type"
    if not value.strip(): return "empty"
    return value if value in ALLOWED_SIDES else "other"

def _bucket(count: int) -> str:
    if count == 0: return "zero"
    if count == 1: return "one"
    if count <= 5: return "two_to_five"
    if count <= 10: return "six_to_ten"
    return "over_ten"

def _private_token(present: bool, value: Any) -> str | None:
    if not present or value is None or isinstance(value, bool): return None
    if isinstance(value, str): return "s:" + value if value.strip() else None
    if _finite(value): return "n:" + repr(value)
    return None
