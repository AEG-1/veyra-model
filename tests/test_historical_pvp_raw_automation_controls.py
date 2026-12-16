from __future__ import annotations

import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))
import summarize_raw_automation_control_crosswalk as crosswalk  # noqa: E402


MISSING = object()


def record(
    *,
    spectator=False,
    side="ally",
    leader=False,
    can_act=False,
    can_toggle=False,
    auto_play=False,
    party_auto_play=False,
    fast_enemy_turns=False,
    solo_mode="private-solo-mode",
    caravan_auto_play=MISSING,
    fully_player_controlled=False,
):
    me = {
        "alive": True,
        "skills": [],
        "username": "private-user-value",
        "user_id": "private-account-value",
    }
    if caravan_auto_play is not MISSING:
        me["caravan_auto_play"] = caravan_auto_play
    return {
        "d": {
            "matchId": "private-match-value",
            "state": {
                "match": {
                    "auto_play": auto_play,
                    "party_auto_play": party_auto_play,
                    "fast_enemy_turns": fast_enemy_turns,
                    "solo_control_mode": solo_mode,
                    "fully_player_controlled": fully_player_controlled,
                },
                "me": me,
                "viewer": {
                    "is_spectator": spectator,
                    "is_party_leader": leader,
                    "can_act": can_act,
                    "can_toggle_auto": can_toggle,
                    "side": side,
                    "username": "private-viewer-value",
                },
            },
        },
        "s": "private-source-value",
    }


def coverage_manifest(summary):
    rows_by_context = summary["perspectiveCounts"]
    contexts = []
    for perspective in ("player", "spectator"):
        rows = rows_by_context[perspective]
        presence = {}
        states = {}
        for field, path in crosswalk.CONTROL_PATHS.items():
            marginal = summary["fieldMarginals"][perspective][field]
            if marginal["rowsPresent"]:
                presence[path] = marginal["rowsPresent"]
            if marginal["stateCounts"]:
                states[path] = marginal["stateCounts"]
        contexts.append({
            "perspective": perspective,
            "rows": rows,
            "field_path_row_presence": presence,
            "field_path_value_states": states,
        })
    return {"families": {"raw": {
        "rows": summary["snapshotCount"],
        "field_path_coverage_by_context": contexts,
    }}}


class RawAutomationControlCrossTabTests(unittest.TestCase):
    def test_same_marginals_can_have_different_same_row_control_tuples(self):
        first = crosswalk.summarize_records([
            record(auto_play=True, party_auto_play=True, fast_enemy_turns=True),
            record(auto_play=False, party_auto_play=False, fast_enemy_turns=False),
        ])
        second = crosswalk.summarize_records([
            record(auto_play=True, party_auto_play=False, fast_enemy_turns=True),
            record(auto_play=False, party_auto_play=True, fast_enemy_turns=False),
        ])
        self.assertEqual(first["fieldMarginals"], second["fieldMarginals"])
        self.assertNotEqual(first["crossTab"], second["crossTab"])

    def test_absent_caravan_setting_is_not_collapsed_into_false(self):
        summary = crosswalk.summarize_records([
            record(caravan_auto_play=MISSING),
            record(caravan_auto_play=False),
        ])
        marginal = summary["fieldMarginals"]["player"]["caravanAutoPlay"]
        self.assertEqual(marginal["rowsPresent"], 1)
        self.assertEqual(marginal["rowsAbsent"], 1)
        self.assertEqual(marginal["stateCounts"], {"boolean:boolean_false": 1})
        states = {row["caravanAutoPlayState"] for row in summary["crossTab"]}
        self.assertEqual(states, {"missing", "boolean:boolean_false"})

    def test_solo_mode_and_unknown_side_values_are_not_emitted(self):
        summary = crosswalk.summarize_records([
            record(solo_mode="secret-mode-name", side="private-side-value")
        ])
        encoded = json.dumps(summary, sort_keys=True)
        self.assertIn('"soloControlModeState": "string:nonempty_string"', encoded)
        self.assertIn('"viewerSide": "other"', encoded)
        for secret in (
            "secret-mode-name",
            "private-side-value",
            "private-user-value",
            "private-account-value",
            "private-match-value",
            "private-viewer-value",
            "private-source-value",
        ):
            self.assertNotIn(secret, encoded)

    def test_explicit_boolean_contract_fails_closed(self):
        malformed = [
            record(auto_play="true"),
            record(party_auto_play=1),
            record(fast_enemy_turns=None),
            record(fully_player_controlled=0),
            record(can_toggle="false"),
        ]
        for row in malformed:
            with self.subTest(row=malformed.index(row)):
                with self.assertRaises(ValueError):
                    crosswalk.summarize_records([row])

    def test_perspective_and_cross_tab_counts_conserve_all_rows(self):
        rows = [
            record(side="ally", auto_play=True, caravan_auto_play=False),
            record(side="enemy", auto_play=False, caravan_auto_play=MISSING),
            record(spectator=True, side="spectator", party_auto_play=True),
            record(spectator=True, side="spectator", fast_enemy_turns=True),
        ]
        summary = crosswalk.summarize_records(rows)
        self.assertEqual(summary["snapshotCount"], 4)
        self.assertEqual(summary["perspectiveCounts"], {"player": 2, "spectator": 2})
        self.assertEqual(sum(row["snapshots"] for row in summary["crossTab"]), 4)
        side_totals = {}
        for row in summary["sideCounts"]:
            side_totals[row["perspective"]] = side_totals.get(row["perspective"], 0) + row["snapshots"]
        self.assertEqual(side_totals, {"player": 2, "spectator": 2})

    def test_joint_marginals_reconcile_to_coverage_and_detect_mutation(self):
        summary = crosswalk.summarize_records([
            record(auto_play=True, party_auto_play=False, caravan_auto_play=False),
            record(auto_play=False, party_auto_play=True, caravan_auto_play=MISSING),
            record(spectator=True, side="spectator", fast_enemy_turns=True),
        ])
        manifest = coverage_manifest(summary)
        crosswalk.validate_summary_against_coverage(summary, manifest)

        broken = json.loads(json.dumps(manifest))
        player = next(
            item for item in broken["families"]["raw"]["field_path_coverage_by_context"]
            if item["perspective"] == "player"
        )
        player["field_path_value_states"][crosswalk.CONTROL_PATHS["autoPlay"]] = {
            "boolean:boolean_false": 2
        }
        with self.assertRaisesRegex(ValueError, "value-state mismatch"):
            crosswalk.validate_summary_against_coverage(summary, broken)


if __name__ == "__main__":
    unittest.main(verbosity=2)
