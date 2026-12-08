from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from review_release_capture import inspect_bytes, safe_route, inspect_directory  # noqa: E402


class ReleaseCaptureReviewTests(unittest.TestCase):
    def test_route_template_keeps_only_allowlisted_endpoints(self):
        route = safe_route(
            "https://example.invalid/pvp_battle_state.php/user12345/PlayerName/123"
            "?csrf=RAW_SECRET#fragment"
        )
        self.assertEqual(
            route,
            "/pvp_battle_state.php/{segment}/{segment}/{segment}",
        )
        self.assertEqual(safe_route("/alice/opaqueToken"), "/{segment}/{segment}")

    def test_report_counts_structure_without_serializing_values(self):
        raw = b"""<!doctype html>
        <html><body>
          <form method="post" action="https://example.invalid/pvp_battle_action.php/PlayerName?csrf=RAW_SECRET">
            <account-private-identifier></account-private-identifier>
            <input type="hidden" name="userId" value="987654">
            <input type="password" name="password" value="PASSWORD_SECRET">
            <input type="checkbox" name="remember" checked>
          </form>
          <script src="https://cdn.example.invalid/eruda.js"></script>
          <script>
            const csrfToken = "CSRF_SECRET";
            const userId = 987654;
            const cookie = document.cookie;
            localStorage.getItem("private");
            fetch("/action", {method: "POST", body: csrfToken});
            navigator.sendBeacon("/beacon", cookie);
            const ws = new WebSocket("wss://example.invalid");
            const es = new EventSource("/events");
            const debug = "chobitsu";
          </script>
        </body></html>"""
        report = inspect_bytes("fixture.html", raw)
        self.assertEqual(report["html"]["forms_by_method"], {"post": 1})
        self.assertEqual(report["html"]["input_counts_by_type_only"], {
            "checkbox": 1, "hidden": 1, "password": 1
        })
        self.assertEqual(
            report["html"]["form_route_templates"],
            {"/pvp_battle_action.php/{segment}": 1},
        )
        self.assertEqual(report["html"]["tag_counts"]["other"], 1)
        self.assertEqual(report["html"]["scripts"]["external"], 1)
        self.assertEqual(report["html"]["scripts"]["inline"], 1)
        counts = report["static_network_reference_counts"]
        self.assertEqual(counts["fetch_calls"], 1)
        self.assertEqual(counts["fetch_calls_with_post_method_nearby"], 1)
        self.assertEqual(counts["send_beacon_calls"], 1)
        self.assertEqual(counts["websocket_constructors"], 1)
        self.assertEqual(counts["event_source_constructors"], 1)
        privacy = report["privacy_and_debug_reference_counts"]
        self.assertEqual(privacy["document_cookie_references"], 1)
        self.assertGreaterEqual(privacy["csrf_term_references"], 1)
        self.assertGreaterEqual(privacy["user_id_term_references"], 1)
        self.assertGreaterEqual(privacy["developer_console_marker_references"], 1)

        encoded = json.dumps(report, sort_keys=True)
        for secret in ("RAW_SECRET", "987654", "PASSWORD_SECRET", "CSRF_SECRET",
                       "csrf=", "document.cookie", "userId", "csrfToken",
                       "https://cdn.example.invalid", "cdn.example.invalid", "PlayerName",
                       "account-private-identifier"):
            self.assertNotIn(secret, encoded)

    def test_pinned_identity_mismatch_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in (
                "PvP_Pre_Season.html", "Solo_PvP_Match.html", "my-file.txt"
            ):
                (root / name).write_text("synthetic fixture", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "identity validation failed"):
                inspect_directory(root, verify_pinned_assets=True)

    def test_directory_requires_all_three_regular_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with self.assertRaisesRegex(ValueError, "missing or not a regular file"):
                inspect_directory(root, verify_pinned_assets=False)


if __name__ == "__main__":
    unittest.main()
