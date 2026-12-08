from __future__ import annotations

import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))
import summarize_viewer_permission_crosswalk as crosswalk  # noqa: E402


def record(*, spectator=False, leader=False, can_act=False, can_toggle=False, side="ally"):
    return {
        "d": {
            "state": {
                "viewer": {
                    "is_spectator": spectator,
                    "is_party_leader": leader,
                    "can_act": can_act,
                    "can_toggle_auto": can_toggle,
                    "side": side,
                    "username": "private-user-value",
                    "id": "private-account-value",
                }
            },
            "matchId": "private-match-value",
        },
        "s": "private-source-value",
    }


def pinned_marginal_manifest():
    def context(perspective, rows, states):
        return {
            "perspective": perspective,
            "rows": rows,
            "field_path_row_presence": {
                f"d.state.viewer.{name}": rows for name in states
            },
            "field_path_value_states": {
                f"d.state.viewer.{name}": value for name, value in states.items()
            },
        }

    return {
        "families": {
            "raw": {
                "rows": crosswalk.RAW_ROWS,
                "field_path_coverage_by_context": [
                    context("player", 56, crosswalk.EXPECTED_STATES["player"]),
                    context("spectator", 42_240, crosswalk.EXPECTED_STATES["spectator"]),
                ],
            }
        }
    }


class ViewerPermissionCrossTabTests(unittest.TestCase):
    def test_same_row_tuples_distinguish_identical_marginals(self):
        # Both samples have one leader and one can_act row. Only the first
        # sample has those flags on the same snapshot; marginals alone cannot
        # distinguish these relationships.
        cooccurring = crosswalk.summarize_records([
            record(leader=True, can_act=True),
            record(leader=False, can_act=False),
        ])
        disjoint = crosswalk.summarize_records([
            record(leader=True, can_act=False),
            record(leader=False, can_act=True),
        ])
        self.assertEqual(cooccurring["snapshotCount"], 2)
        self.assertEqual(disjoint["snapshotCount"], 2)
        self.assertNotEqual(cooccurring["permissionTuples"], disjoint["permissionTuples"])
        first = cooccurring["permissionTuples"]
        self.assertIn(
            {"perspective": "player", "viewerSide": "ally", "isPartyLeader": True,
             "canAct": True, "canToggleAuto": False, "snapshots": 1},
            first,
        )

    def test_permission_tuple_counts_reconcile_all_rows(self):
        rows = [
            record(leader=True, can_act=True, can_toggle=True, side="ally"),
            record(leader=False, can_act=False, can_toggle=False, side="enemy"),
            record(spectator=True, leader=True, side="spectator"),
            record(spectator=True, leader=False, side="spectator"),
        ]
        summary = crosswalk.summarize_records(rows)
        self.assertEqual(summary["snapshotCount"], 4)
        self.assertEqual(summary["perspectiveCounts"], {"player": 2, "spectator": 2})
        self.assertEqual(
            sum(item["snapshots"] for item in summary["permissionTuples"]),
            4,
        )
        self.assertEqual(
            sum(item["snapshots"] for item in summary["byPerspectiveAndSide"]),
            4,
        )

    def test_unrecognized_side_is_redacted_to_other(self):
        summary = crosswalk.summarize_records([record(side="private-side-value")])
        encoded = json.dumps(summary, sort_keys=True)
        self.assertIn('"viewerSide": "other"', encoded)
        self.assertNotIn("private-side-value", encoded)
        self.assertNotIn("private-user-value", encoded)
        self.assertNotIn("private-account-value", encoded)
        self.assertNotIn("private-match-value", encoded)
        self.assertNotIn("private-source-value", encoded)

    def test_missing_null_and_numeric_boolean_flags_fail_closed(self):
        invalid_records = [
            {"d": {"state": {"viewer": {}}}},
            record(can_act=0),
            record(can_toggle=False),
            record(side=""),
        ]
        invalid_records[2]["d"]["state"]["viewer"]["can_toggle_auto"] = None
        for invalid in invalid_records:
            with self.subTest(invalid=invalid is invalid_records[0]):
                with self.assertRaises(ValueError):
                    crosswalk.summarize_records([invalid])

    def test_pinned_marginals_validate_the_joint_table(self):
        # The coverage receipt pins only a nonempty-string side marginal, not
        # its value distribution. Unknown values must safely pool as "other".
        player_rows = [record(leader=True, can_act=True, can_toggle=True, side="unlisted-side") ]
        player_rows.extend(
            record(leader=True, side="unlisted-side") for _ in range(18)
        )
        player_rows.extend(
            record(side="unlisted-side") for _ in range(37)
        )
        spectator_rows = [
            record(spectator=True, leader=True, side="spectator")
            for _ in range(2_738)
        ]
        spectator_rows.extend(
            record(spectator=True, side="spectator")
            for _ in range(42_240 - 2_738)
        )
        summary = crosswalk.summarize_records(player_rows + spectator_rows)
        crosswalk.validate_summary_against_coverage(summary, pinned_marginal_manifest())

        broken = json.loads(json.dumps(summary))
        broken["permissionTuples"][0]["snapshots"] += 1
        with self.assertRaisesRegex(ValueError, "joint table"):
            crosswalk.validate_summary_against_coverage(
                broken, pinned_marginal_manifest()
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
