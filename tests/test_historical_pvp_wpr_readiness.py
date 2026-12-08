from __future__ import annotations

import json
import unittest

from scripts.historical_pvp_corpus.analyze_pinned_wpr_readiness import (
    aggregate_wpr_readiness,
    render_markdown,
)
from scripts.historical_pvp_corpus.analyze_pinned_match_logs import AnalysisError


class HistoricalWprReadinessTests(unittest.TestCase):
    def test_join_counts_actor_groups_and_winner_candidates_are_aggregate_only(self):
        matches = [
            {"type": "match_summary", "d": {
                "matchId": "private-match-alpha", "ver": "0.5.3.0", "mode": "team",
                "result": "private-result-win", "winner": "Private Player A", "ended": True,
                "myKey": "private-battle-key", "mySide": "ally",
            }},
            {"type": "match_summary", "d": {
                "matchId": "private-match-alpha", "ver": "0.5.3.0", "mode": "team",
                "result": None, "winner": "Private Player A", "ended": True,
            }},
            {"type": "match_summary", "d": {
                "matchId": "private-match-beta", "ver": "0.5.2.0", "mode": "solo",
                "result": "private-result-loss", "winner": "Private Player B", "ended": True,
            }},
            {"type": "match_summary", "d": {"result": "unjoinable-private-result"}},
        ]
        raw = [
            {"type": "raw_state", "d": {
                "matchId": "private-match-alpha",
                "state": {
                    "viewer": {"is_spectator": False, "side": "ally"},
                    "match": {"winner_side": "enemy"},
                    "season_match": {"winner_side": "enemy"},
                },
            }},
            {"type": "raw_state", "d": {
                "matchId": "private-match-alpha",
                "state": {
                    "viewer": {"is_spectator": True, "side": "spectator"},
                    "match": {"winner_side": "enemy"},
                    "season_match": {"winner_side": "enemy"},
                },
            }},
            {"type": "raw_state", "d": {
                "matchId": "private-match-beta",
                "state": {
                    "viewer": {"is_spectator": False, "side": "enemy"},
                    "match": {"winner_side": "ally"},
                    "season_match": {"winner_side": "ally"},
                },
            }},
            {"type": "raw_state", "d": {
                "state": {
                    "viewer": {"is_spectator": False, "side": "ally"},
                    "match": {"winner_side": "unrecognized-winner"},
                    "season_match": {"winner_side": ""},
                },
            }},
        ]
        turns = [
            {"type": "turn", "d": {"matchId": "private-match-alpha", "turn": {"userId": "private-user-1"}}},
            {"type": "turn", "d": {"matchId": "private-match-beta", "turn": {"userId": "private-user-1"}}},
            {"type": "turn", "d": {"matchId": "private-match-beta", "turn": {"userId": "private-user-2"}}},
            {"type": "turn", "d": {"matchId": "private-match-beta", "turn": {"userId": None}}},
        ]

        result = aggregate_wpr_readiness(matches, raw, turns)
        encoded = json.dumps(result, sort_keys=True)
        markdown = render_markdown(result)

        self.assertEqual(result["counts"]["match_rows"], 4)
        self.assertEqual(result["counts"]["unique_match_ids_in_summaries"], 2)
        self.assertEqual(result["counts"]["match_rows_without_key"], 1)
        self.assertEqual(result["counts"]["duplicate_match_rows"], 1)
        self.assertEqual(result["counts"]["duplicate_match_ids_with_field_state_conflict"], 1)
        self.assertEqual(result["counts"]["raw_rows"], 4)
        self.assertEqual(result["counts"]["raw_rows_without_key"], 1)
        self.assertEqual(result["counts"]["unique_match_ids_in_raw"], 2)
        self.assertEqual(result["counts"]["player_perspective_raw_rows"], 2)
        self.assertEqual(result["counts"]["player_perspective_unique_matches"], 2)
        self.assertEqual(result["counts"]["turn_rows"], 4)
        self.assertEqual(result["counts"]["turn_rows_without_actor_key"], 1)
        self.assertEqual(result["counts"]["unique_turn_user_ids"], 2)
        self.assertEqual(result["counts"]["actors_seen_in_multiple_matches"], 1)
        self.assertEqual(result["counts"]["actor_disjoint_components"], 1)
        self.assertEqual(result["counts"]["largest_actor_connected_component_matches"], 2)
        self.assertEqual(result["join_intersections"]["all_three"], 2)

        self.assertEqual(
            result["winner_side_observations"]["player_perspective_relative_outcome_candidates"],
            {
                "excluded_spectator_or_unknown": 2,
                "not_canonical_or_unoriented": 0,
                "viewer_loss_candidate": 2,
            },
        )
        self.assertEqual(
            result["winner_side_observations"]["within_snapshot_field_agreement"],
            {"not_both_canonical": 1, "same": 3},
        )
        self.assertEqual(result["readiness"]["status"], "not_ready_for_real_data_wpr_fit_or_qualification")
        self.assertFalse(result["readiness"]["thresholds_frozen"])

        for secret in (
            "private-match-alpha", "private-match-beta", "private-user-1",
            "private-user-2", "Private Player A", "Private Player B",
            "private-battle-key", "private-result-win", "private-result-loss",
            "unrecognized-winner", "unjoinable-private-result",
        ):
            self.assertNotIn(secret, encoded)
            self.assertNotIn(secret, markdown)
        self.assertFalse(result["source"]["identifiers_emitted"])
        self.assertFalse(result["source"]["raw_rows_emitted"])

    def test_malformed_family_rows_fail_closed(self):
        with self.assertRaisesRegex(AnalysisError, "Pinned match row has an invalid data object"):
            aggregate_wpr_readiness([{"type": "match_summary", "d": None}], [], [])
        with self.assertRaisesRegex(AnalysisError, "Pinned raw row has an invalid data object"):
            aggregate_wpr_readiness([], [{"type": "raw_state", "d": None}], [])
        with self.assertRaisesRegex(AnalysisError, "Pinned turn row has an invalid data object"):
            aggregate_wpr_readiness([], [], [{"type": "turn", "d": []}])

    def test_empty_artifact_families_have_explicit_zero_denominators(self):
        result = aggregate_wpr_readiness([], [], [])
        self.assertEqual(result["counts"]["match_rows"], 0)
        self.assertEqual(result["counts"]["raw_rows"], 0)
        self.assertEqual(result["counts"]["turn_rows"], 0)
        self.assertEqual(result["split_feasibility"]["actor_disjoint_component_count"], 0)
        self.assertEqual(result["readiness"]["qualification_decision"], "not_assessed")


if __name__ == "__main__":
    unittest.main()
