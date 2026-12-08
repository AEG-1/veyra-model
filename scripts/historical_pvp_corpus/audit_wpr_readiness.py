#!/usr/bin/env python3
"""Aggregate-only target, join and split-readiness audit for the pinned WPR corpus.

Consumes the existing converted Parquet artifact. Identifiers are transient
in-memory join keys; raw values, names, identifiers and identifier hashes are
never serialized. No model is fitted and no qualification metric is computed.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
from typing import Any, Iterable

from scripts.historical_pvp_corpus.analyze_pinned_match_logs import (
    AnalysisError,
    EXPECTED_ARCHIVE_SHA256,
    EXPECTED_MANIFEST_SHA256,
    SOURCE_HEAD_SHA,
    SOURCE_REPORT_SHA256,
    SOURCE_RUN_ID,
    exact_integer,
    sha256_file,
)

EXPECTED_ROWS = {"matches": 29_756, "turns": 492_520, "raws": 42_296}
SCHEMA = "