#!/usr/bin/env python3
"""Create a value-free structural summary of the pinned VEYRA HTML captures.

The input files are treated as inert bytes. This program never imports, executes,
or evaluates captured JavaScript and never writes source markup to the report.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit


ASSET_LOCKS = {
    "PvP_Pre_Season.html": {
        "bytes": 233136,
        "sha256": "69803d2a1664bd676a4e21de6feacdb6dcca647fdd8255529d12185b0155bc65",
    },
    "Solo_PvP_Match.html": {
        "bytes": 205101,
        "sha256": "11c23d54d3df2be57320bb7e1160ec5145e24d75854d3585fc6c281e63536d7e",
    },
    "my-file.txt": {
        "bytes": 418632,
        "sha256": "eeea8c232b7ddf5e63464130cccdf6f9316ea9699c9ae6a59f66dd91c4998cb9",
    },
}
RELEASE_TAG = "htmldump"
INPUT_TYPES = {
    "button", "checkbox", "color", "date", "datetime-local", "email",
    "file", "hidden", "image", "month", "number", "password", "radio",
    "range", "reset", "search", "submit", "tel", "text", "time", "url",
    "week",
}

# Only endpoint names already present in the maintained, sanitized state/action
# contract may survive in a report. All other path segments are untrusted values.
SAFE_ROUTE_SEGMENTS = frozenset({
    "pvp_battle_state.php",
    "pvp_battle_action.php",
})
# Keep ordinary structural HTML tags useful; collapse custom/unknown tag names
# so a source-derived identifier cannot become a JSON object key in the report.
SAFE_HTML_TAGS = frozenset({
    "a", "article", "aside", "b", "body", "br", "button", "caption",
    "code", "dd", "div", "dl", "dt", "em", "fieldset", "figcaption",
    "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6",
    "head", "header", "hr", "html", "i", "iframe", "img", "input",
    "label", "legend", "li", "link", "main", "meta", "nav", "noscript",
    "ol", "option", "p", "script", "section", "select", "small", "source",
    "span", "strong", "style", "summary", "table", "tbody", "td", "textarea",
    "tfoot", "th", "thead", "title", "tr", "ul",
})


def safe_route(raw: str | None) -> str:
    """Keep only allowlisted API endpoints; redact every other path segment."""
    if not raw:
        return "(implicit)"
    try:
        path = urlsplit(raw).path or "/"
    except ValueError:
        return "(unparseable)"
    result: list[str] = []
    for segment in path.split("/"):
        if not segment:
            result.append(segment)
        elif segment in SAFE_ROUTE_SEGMENTS:
            result.append(segment)
        else:
            result.append("{segment}")
    template = "/".join(result)
    return template[:160]


class StructuralParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.forms_by_method: Counter[str] = Counter()
        self.form_routes: Counter[str] = Counter()
        self.input_types: Counter[str] = Counter()
        self.script_tags = 0
        self.inline_scripts = 0
        self.external_scripts = 0
        self.protocol_relative_scripts = 0
        self.inline_event_handlers = 0
        self.iframes = 0
        self.meta_refreshes = 0
        self.tags: Counter[str] = Counter()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        values = {str(k).lower(): v for k, v in attrs if k}
        self.tags[tag if tag in SAFE_HTML_TAGS else "other"] += 1
        if tag == "form":
            method = (values.get("method") or "get").strip().lower()
            if method not in {"get", "post"}:
                method = "other"
            self.forms_by_method[method] += 1
            self.form_routes[safe_route(values.get("action"))] += 1
        elif tag == "input":
            kind = (values.get("type") or "text").strip().lower()
            self.input_types[kind if kind in INPUT_TYPES else "other"] += 1
        elif tag == "script":
            self.script_tags += 1
            src = values.get("src")
            if src:
                self.external_scripts += 1
                if str(src).startswith("//"):
                    self.protocol_relative_scripts += 1
            else:
                self.inline_scripts += 1
        elif tag == "iframe":
            self.iframes += 1
        elif tag == "meta":
            if (values.get("http-equiv") or "").strip().lower() == "refresh":
                self.meta_refreshes += 1
        self.inline_event_handlers += sum(
            1 for key in values if key.startswith("on") and len(key) > 2
        )


def _count(pattern: str, text: str, flags: int = re.IGNORECASE) -> int:
    return len(re.findall(pattern, text, flags))


def inspect_bytes(name: str, raw: bytes) -> dict[str, object]:
    # Decode only so HTMLParser and static regular expressions can count shape.
    # Never include any decoded source value or snippet in the returned report.
    source = raw.decode("utf-8", errors="replace")
    parser = StructuralParser()
    parser.feed(source)
    parser.close()

    fetch_calls = list(re.finditer(r"\bfetch\s*\(", source, re.IGNORECASE))
    fetch_post_calls = 0
    for match in fetch_calls:
        window = source[match.start():match.start() + 700]
        if re.search(r"\bmethod\s*:\s*['\"]post['\"]", window, re.IGNORECASE):
            fetch_post_calls += 1

    return {
        "asset": name,
        "source_bytes": len(raw),
        "source_sha256": hashlib.sha256(raw).hexdigest(),
        "html": {
            "tag_counts": dict(sorted(parser.tags.items())),
            "forms_by_method": dict(sorted(parser.forms_by_method.items())),
            "form_route_templates": dict(sorted(parser.form_routes.items())),
            "input_counts_by_type_only": dict(sorted(parser.input_types.items())),
            "scripts": {
                "total": parser.script_tags,
                "inline": parser.inline_scripts,
                "external": parser.external_scripts,
                "protocol_relative_external": parser.protocol_relative_scripts,
                "inline_event_handlers": parser.inline_event_handlers,
            },
            "iframes": parser.iframes,
            "meta_refreshes": parser.meta_refreshes,
        },
        "static_network_reference_counts": {
            "fetch_calls": len(fetch_calls),
            "fetch_calls_with_post_method_nearby": fetch_post_calls,
            "xhr_open_post_calls": _count(r"\.open\s*\(\s*['\"]post['\"]", source),
            "axios_post_calls": _count(r"\baxios\s*\.\s*post\s*\(", source),
            "jquery_post_calls": _count(r"\$\s*\.\s*post\s*\(", source),
            "send_beacon_calls": _count(r"\bsendBeacon\s*\(", source),
            "websocket_constructors": _count(r"\bnew\s+WebSocket\s*\(", source),
            "event_source_constructors": _count(r"\bnew\s+EventSource\s*\(", source),
            "absolute_url_literal_occurrences": _count(r"https?://", source),
        },
        "privacy_and_debug_reference_counts": {
            "document_cookie_references": _count(r"document\s*\.\s*cookie", source),
            "csrf_term_references": _count(r"csrf", source),
            "user_id_term_references": _count(r"userId|user_id", source),
            "local_storage_references": _count(r"localStorage", source),
            "session_storage_references": _count(r"sessionStorage", source),
            "developer_console_marker_references": _count(r"eruda|chobitsu", source),
        },
    }


def inspect_directory(source_dir: Path, *, verify_pinned_assets: bool = True) -> dict[str, object]:
    profiles: list[dict[str, object]] = []
    for name in sorted(ASSET_LOCKS):
        path = source_dir / name
        if path.is_symlink() or not path.is_file():
            raise ValueError("Expected pinned release asset is missing or not a regular file")
        raw = path.read_bytes()
        expected = ASSET_LOCKS[name]
        actual_digest = hashlib.sha256(raw).hexdigest()
        if verify_pinned_assets and (
            len(raw) != expected["bytes"] or actual_digest != expected["sha256"]
        ):
            raise ValueError("Pinned release asset identity validation failed")
        profiles.append(inspect_bytes(name, raw))

    totals: Counter[str] = Counter()
    for profile in profiles:
        for key, value in profile["static_network_reference_counts"].items():
            totals[key] += int(value)
    return {
        "report_version": 1,
        "source": {
            "release_tag": RELEASE_TAG,
            "asset_count": len(profiles),
            "identity_verified": bool(verify_pinned_assets),
            "raw_source_uploaded": False,
            "html_or_javascript_executed": False,
        },
        "asset_profiles": profiles,
        "aggregate_static_network_reference_counts": dict(sorted(totals.items())),
        "privacy_boundary": {
            "raw_markup_in_report": False,
            "input_names_or_values_in_report": False,
            "cookies_tokens_or_account_ids_in_report": False,
            "query_strings_or_fragments_in_routes": False,
            "script_source_urls_in_report": False,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--skip-asset-lock-for-tests", action="store_true")
    args = parser.parse_args()
    report = inspect_directory(
        args.source_dir,
        verify_pinned_assets=not args.skip_asset_lock_for_tests,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(report, indent=2, sort_keys=True, ensure_ascii=True) + "\n",
        encoding="utf-8",
    )
    print("Sanitized release structure report written; raw source not included.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
