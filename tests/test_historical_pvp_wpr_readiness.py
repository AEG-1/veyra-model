from __future__ import annotations
import json
import unittest
from scripts.historical_pvp_corpus.analyze_pinned_wpr_readiness import audit_records, render_markdown


def team(name, hp):
    return {"players_by_num": {name: {"username": name, "hp": hp, "hp_max": 100, "alive": hp > 0,
                                      "shield": 5, "advanced_resource": 25, "advanced_resource_max": 100}}}


def raw(mid, *, ended, winner="", season_winner="", turn=1):
    return {"d": {"matchId": mid, "state": {"viewer": {"is_spectator": True},
        "match": {"ended": ended, "winner_side": winner, "turn_no": turn},
        "season_match": {"winner_side": season_winner},
        "teams": {"ally": team("PRIVATE_ALLY_NAME", 80), "enemy": team("PRIVATE_ENEMY_NAME", 60)}}}}


def turn(mid, actor, turn_no=1, side="ally"):
    return {"d": {"matchId": mid, "turnNo": turn_no, "turn": {"userId": actor, "side": side}}}


_MISSING = object()


def summary(mid, mode="solo", result=_MISSING, winner=_MISSING, session_id=_MISSING):
    data = {"matchId": mid, "mode": mode}
    if result is not _MISSING:
        data["result"] = result
    if winner is not _MISSING:
        data["winner"] = winner
    if session_id is not _MISSING:
        data["sessionId"] = session_id
    return {"d": data}


class WprSnapshotReadinessTests(unittest.TestCase):
    def test_joins_only_preterminal_spectator_state_to_agreeing_terminal_label(self):
        result = audit_records([summary("private-a")], [turn("private-a", 11), turn("private-a", 22, side="enemy")],
                               [raw("private-a", ended=False, turn=3), raw("private-a", ended=True, winner="ally", season_winner="ally", turn=4)])
        self.assertEqual(result["counts"]["preterminal_feature_rows_with_same_match_terminal_label"], 1)
        self.assertEqual(result["labelled_match_side_counts"], {"ally": 1, "enemy": 0})
        self.assertFalse(result["source_scope"]["terminal_snapshots_used_as_features"])

    def test_player_perspective_and_terminal_rows_are_excluded_from_features(self):
        player = raw("private-player", ended=False)
        player["d"]["state"]["viewer"]["is_spectator"] = False
        result = audit_records([], [turn("private-player", 11)],
                               [player, raw("private-terminal", ended=True, winner="enemy", season_winner="enemy")])
        self.assertEqual(result["counts"]["raw_player_perspective_rows"], 1)
        self.assertEqual(result["counts"].get("preterminal_feature_rows_with_same_match_terminal_label", 0), 0)

    def test_prediction_time_contract_remains_explicitly_unestablished(self):
        result = audit_records([summary("private-prediction")], [turn("private-prediction", 301)],
                               [raw("private-prediction", ended=False),
                                raw("private-prediction", ended=True, winner="ally", season_winner="ally")])
        contract = result["prediction_contract"]
        self.assertEqual(contract["status"], "not_established")
        self.assertEqual(contract["prediction_time"], "not_established")
        self.assertEqual(contract["target"], "same_match_terminal_side")
        self.assertEqual(contract["reason"], "no_source_supported_prediction_time_or_snapshot_ordering")
        self.assertFalse(contract["turn_no_used_as_prediction_time"])
        self.assertFalse(contract["timestamp_used"])
        markdown = render_markdown(result)
        self.assertIn("Prediction time: not_established", markdown)
        self.assertIn("Target: same_match_terminal_side", markdown)

    def test_terminal_and_preterminal_feature_prevalence_use_separate_denominators(self):
        matches = ["private-feature-a", "private-feature-b", "private-terminal-only"]
        raws = [
            raw(matches[0], ended=False, turn=1),
            raw(matches[0], ended=True, winner="ally", season_winner="ally", turn=2),
            raw(matches[1], ended=False, turn=1),
            raw(matches[1], ended=True, winner="ally", season_winner="ally", turn=2),
            raw(matches[2], ended=True, winner="enemy", season_winner="enemy", turn=1),
        ]
        turns = [turn(mid, index + 100) for index, mid in enumerate(matches)]
        result = audit_records([summary(mid) for mid in matches], turns, raws)
        all_terminal = result["labelled_match_natural_prevalence"]
        feature_cohort = result["preterminal_feature_labelled_match_natural_prevalence"]
        self.assertEqual(all_terminal["labelled_match_denominator"], 3)
        self.assertEqual(all_terminal["ally"], 2 / 3)
        self.assertEqual(all_terminal["enemy"], 1 / 3)
        self.assertEqual(feature_cohort["labelled_feature_match_denominator"], 2)
        self.assertEqual(feature_cohort["ally"], 1)
        self.assertEqual(feature_cohort["enemy"], 0)
        encoded = json.dumps(result, sort_keys=True)
        for secret in matches:
            self.assertNotIn(secret, encoded)

    def test_match_summary_outcome_categories_are_sanitized_and_unmapped(self):
        matches = [
            summary("private-summary-draw", result="draw", winner="unknown"),
            summary("private-summary-ally-token", result="ally", winner="win"),
            summary("private-summary-other", result="private participant name", winner={"secret": "value"}),
            summary("private-summary-null", result=None, winner=False),
            summary("private-summary-missing"),
        ]
        turns = [turn("private-summary-draw", 11), turn("private-summary-ally-token", 12)]
        raws = [
            raw("private-summary-draw", ended=True, winner="ally", season_winner="ally"),
            raw("private-summary-ally-token", ended=True, winner="enemy", season_winner="enemy"),
        ]
        result = audit_records(matches, turns, raws)
        categories = result["match_summary_outcome_categories"]
        self.assertEqual(categories["result"]["draw_token_unmapped"], 1)
        self.assertEqual(categories["result"]["ally_token_unmapped"], 1)
        self.assertEqual(categories["result"]["other_string_redacted"], 1)
        self.assertEqual(categories["result"]["null"], 1)
        self.assertEqual(categories["result"]["missing"], 1)
        self.assertEqual(categories["winner"]["unknown_token"], 1)
        self.assertEqual(categories["winner"]["generic_win_word_unmapped"], 1)
        self.assertEqual(categories["winner"]["malformed_or_unhandled_type"], 1)
        self.assertEqual(categories["winner"]["boolean_false"], 1)
        mapping = result["summary_to_raw_winner_mapping"]
        self.assertEqual(mapping["status"], "not_established")
        cross_family = result["cross_family_consistency"]
        self.assertEqual(cross_family["status"], "not_established")
        self.assertEqual(cross_family["summary_and_valid_terminal_raw_matches_available"], 2)
        self.assertEqual(cross_family["compared_matches"], 0)
        self.assertEqual(cross_family["unmappable_matches"], 2)
        encoded, markdown = json.dumps(result, sort_keys=True), render_markdown(result)
        for secret in ("private-summary-draw", "private-summary-ally-token",
                       "private participant name", "private-raw-value-974", "private-summary-other"):
            self.assertNotIn(secret, encoded)
            self.assertNotIn(secret, markdown)

    def test_duplicate_summary_outcome_categories_report_conflicts_without_mapping(self):
        matches = [
            summary("private-summary-duplicate", result="ally", winner="win"),
            summary("private-summary-duplicate", result="draw", winner="loss"),
            summary("private-summary-stable", result="unknown", winner="other"),
            summary("private-summary-stable", result="unknown", winner="other"),
        ]
        result = audit_records(matches, [], [])
        conflicts = result["match_summary_duplicate_outcome_conflicts"]
        self.assertEqual(conflicts["duplicate_match_keys"], 2)
        self.assertEqual(conflicts["keys_with_conflicting_result_categories"], 1)
        self.assertEqual(conflicts["keys_with_conflicting_winner_categories"], 1)
        self.assertEqual(conflicts["keys_with_any_outcome_category_conflict"], 1)
        self.assertEqual(conflicts["scope"],
                         "category_level_only; distinct values inside redacted buckets are intentionally not compared")
        self.assertEqual(result["summary_to_raw_winner_mapping"]["status"], "not_established")
        encoded = json.dumps(result, sort_keys=True)
        for secret in ("private-summary-duplicate", "private-summary-stable"):
            self.assertNotIn(secret, encoded)

    def test_conflicting_terminal_sides_fail_closed(self):
        result = audit_records([], [turn("private-conflict", 11)], [
            raw("private-conflict", ended=False),
            raw("private-conflict", ended=True, winner="ally", season_winner="ally"),
            raw("private-conflict", ended=True, winner="enemy", season_winner="enemy")])
        self.assertEqual(result["counts"]["matches_with_conflicting_terminal_winner_sides"], 1)
        self.assertEqual(result["counts"].get("preterminal_feature_rows_with_same_match_terminal_label", 0), 0)

    def test_winner_field_disagreement_fails_closed(self):
        result = audit_records([], [turn("private-disagree", 11)], [
            raw("private-disagree", ended=False),
            raw("private-disagree", ended=True, winner="ally", season_winner="enemy")])
        self.assertEqual(result["counts"]["terminal_winner_field_conflict_rows"], 1)

    def test_draw_and_other_winner_values_have_distinct_sanitized_categories(self):
        result = audit_records([], [turn("private-draw", 11), turn("private-other", 12)], [
            raw("private-draw", ended=False),
            raw("private-draw", ended=True, winner="draw", season_winner="draw"),
            raw("private-other", ended=False),
            raw("private-other", ended=True, winner="secret-side", season_winner="secret-side")])
        counts = result["counts"]
        self.assertEqual(counts["raw_winner_side_category_draw"], 1)
        self.assertEqual(counts["season_winner_side_category_draw"], 1)
        self.assertEqual(counts["raw_winner_side_category_other_string"], 1)
        self.assertEqual(counts["season_winner_side_category_other_string"], 1)
        self.assertEqual(counts["terminal_missing_or_unknown_winner_side_rows"], 2)
        encoded = json.dumps(result, sort_keys=True)
        self.assertNotIn("secret-side", encoded)
        self.assertNotIn("private-draw", encoded)

    def test_unknown_winner_value_is_not_promoted_to_binary_label(self):
        result = audit_records([], [turn("private-unknown", 11)], [
            raw("private-unknown", ended=False),
            raw("private-unknown", ended=True, winner="secret-side", season_winner="secret-side")])
        self.assertEqual(result["counts"]["terminal_missing_or_unknown_winner_side_rows"], 1)

    def test_in_progress_nonempty_winner_is_excluded(self):
        result = audit_records([], [turn("private-progress", 11)], [
            raw("private-progress", ended=False, winner="ally", season_winner="ally"),
            raw("private-progress", ended=True, winner="ally", season_winner="ally")])
        self.assertEqual(result["counts"]["in_progress_rows_with_nonempty_winner_side"], 1)

    def test_actor_overlap_unites_matches_before_partition_assignment(self):
        mids = [f"private-match-{i}" for i in range(6)]
        raws, matches = [], []
        for mid in mids:
            raws += [raw(mid, ended=False), raw(mid, ended=True, winner="ally", season_winner="ally")]
            matches.append(summary(mid))
        turns = [turn(mids[0], 100), turn(mids[1], 100), turn(mids[2], 200), turn(mids[3], 200),
                 turn(mids[4], 300), turn(mids[5], 400)]
        split = audit_records(matches, turns, raws)["actor_component_split"]
        self.assertEqual(split["eligible_matches"], 6)
        self.assertEqual(split["component_count"], 4)
        self.assertEqual(sum(x["matches"] for x in split["parts"].values()), 6)
        self.assertEqual(sum(x["components"] for x in split["parts"].values()), 4)
        self.assertEqual(split["parts_nonempty"], all(x["components"] > 0 for x in split["parts"].values()))
        self.assertEqual(sum(x["components"] for x in split["parts"].values()), split["component_count"])
        self.assertIn(split["split_feasibility"], {
            "insufficient_actor_components_for_four_way_split",
            "each_partition_requires_at_least_two_actor_components",
            "one_or_more_partitions_missing_an_outcome_class",
            "actor_disjoint_partitions_present_with_both_classes_and_two_components_each"
        })

    def test_session_id_candidate_links_actor_components_without_establishing_roots(self):
        mids = ["private-session-match-a", "private-session-match-b", "private-session-match-c"]
        records = [
            summary(mids[0], session_id="private-session-shared"),
            summary(mids[1], session_id="private-session-shared"),
            summary(mids[2], session_id="private-session-other"),
        ]
        raws = []
        for mid in mids:
            raws.extend([
                raw(mid, ended=False),
                raw(mid, ended=True, winner="ally", season_winner="ally"),
            ])
        turns = [turn(mid, actor) for mid, actor in zip(mids, (11, 22, 33))]
        result = audit_records(records, turns, raws)
        candidate = result["session_grouping_candidate"]
        self.assertEqual(candidate["status"], "candidate_grouping_not_validated_as_root")
        self.assertEqual(candidate["field"], "matches.d.sessionId")
        self.assertEqual(candidate["distinct_session_keys"], 2)
        self.assertEqual(candidate["distinct_matches_with_session_key"], 3)
        self.assertEqual(candidate["sessions_linking_multiple_matches"], 1)
        self.assertEqual(candidate["session_match_count_buckets"], {"1": 1, "2_to_5": 1})
        self.assertEqual(candidate["eligible_matches_with_session_key"], 3)
        self.assertEqual(candidate["eligible_matches_without_session_key"], 0)
        self.assertEqual(candidate["eligible_sessions_spanning_multiple_actor_components"], 1)
        self.assertEqual(candidate["actor_component_count_before_session_links"], 3)
        self.assertEqual(candidate["actor_component_count_after_candidate_session_links"], 2)
        self.assertEqual(candidate["largest_candidate_session_linked_component_match_share"], 2 / 3)
        self.assertFalse(candidate["used_for_partition_assignment"])
        self.assertFalse(candidate["root_identity_established"])
        self.assertEqual(result["shared_root_disjointness"]["status"], "not_established")
        encoded, markdown = json.dumps(result, sort_keys=True), render_markdown(result)
        for secret in (*mids, "private-session-shared", "private-session-other"):
            self.assertNotIn(secret, encoded)
            self.assertNotIn(secret, markdown)

    def test_session_id_candidate_reports_ambiguous_match_mappings_and_missing_states(self):
        rows = [
            summary("private-session-ambiguous", session_id="private-session-one"),
            summary("private-session-ambiguous", session_id="private-session-two"),
            summary("private-session-neighbor", session_id="private-session-one"),
            summary("private-session-missing"),
            summary("private-session-null", session_id=None),
            summary("private-session-empty", session_id="  "),
        ]
        result = audit_records(rows, [], [])
        candidate = result["session_grouping_candidate"]
        self.assertEqual(candidate["distinct_session_keys"], 2)
        self.assertEqual(candidate["distinct_matches_with_session_key"], 2)
        self.assertEqual(candidate["matches_with_multiple_session_keys"], 1)
        self.assertEqual(candidate["sessions_linking_multiple_matches"], 1)
        self.assertEqual(candidate["session_id_field_states"]["missing"], 1)
        self.assertEqual(candidate["session_id_field_states"]["null"], 1)
        self.assertEqual(candidate["session_id_field_states"]["empty_string"], 1)
        self.assertEqual(candidate["root_identity_established"], False)
        self.assertIn("Session ID field states:", render_markdown(result))
        self.assertIn("Eligible matches with multiple session keys: 1", render_markdown(result))
        encoded = json.dumps(result, sort_keys=True)
        for secret in ("private-session-ambiguous", "private-session-neighbor",
                       "private-session-one", "private-session-two"):
            self.assertNotIn(secret, encoded)

    def test_actorless_match_is_not_in_actor_disjoint_partition(self):
        result = audit_records([], [turn("private-actorless", 0)],
                               [raw("private-actorless", ended=False),
                                raw("private-actorless", ended=True, winner="enemy", season_winner="enemy")])
        self.assertEqual(result["counts"]["distinct_preterminal_labelled_matches_without_actor_identity"], 1)
        self.assertEqual(result["actor_component_split"]["eligible_matches"], 0)

    def test_duplicate_raw_and_turn_keys_are_counted(self):
        result = audit_records([], [turn("private-dup", 10), turn("private-dup", 10)], [
            raw("private-dup", ended=False, turn=2), raw("private-dup", ended=False, turn=2),
            raw("private-dup", ended=True, winner="ally", season_winner="ally", turn=3)])
        self.assertEqual(result["counts"]["raw_snapshot_duplicate_match_turn_keys"], 1)
        self.assertEqual(result["counts"]["turn_duplicate_match_turn_actor_keys"], 1)

    def test_identifiers_names_and_row_values_are_never_emitted(self):
        mid = "private-match-secret-987"
        result = audit_records([summary(mid)], [turn(mid, 123456789)],
                               [raw(mid, ended=False), raw(mid, ended=True, winner="ally", season_winner="ally")])
        encoded, markdown = json.dumps(result, sort_keys=True), render_markdown(result)
        for secret in (mid, "PRIVATE_ALLY_NAME", "PRIVATE_ENEMY_NAME", "123456789"):
            self.assertNotIn(secret, encoded)
            self.assertNotIn(secret, markdown)
        self.assertFalse(result["source_scope"]["raw_ids_names_or_row_values_emitted"])
        self.assertEqual(result["shared_root_disjointness"]["status"], "not_established")



    def test_typed_integer_match_keys_are_joined_and_serialized_as_counts_only(self):
        result = audit_records([summary(7001)], [turn(7001, 101)],
                               [raw(7001, ended=False),
                                raw(7001, ended=True, winner="ally", season_winner="ally")])
        self.assertEqual(result["counts"]["unique_match_summary_ids"], 1)
        self.assertEqual(result["counts"]["unique_raw_spectator_match_ids"], 1)
        self.assertEqual(result["counts"]["distinct_matches_with_preterminal_feature_and_label"], 1)
        encoded = json.dumps(result, sort_keys=True)
        self.assertNotIn("7001", encoded)
        self.assertNotIn("101", encoded)

    def test_invalid_family_rows_are_aggregated_without_emitting_values(self):
        result = audit_records([{"d": None}], [{"d": []}], [{"d": None}])
        self.assertEqual(result["counts"]["match_summary_invalid_data_rows"], 1)
        self.assertEqual(result["counts"]["turn_invalid_data_rows"], 1)
        self.assertEqual(result["counts"]["raw_invalid_data_rows"], 1)
        encoded = json.dumps(result, sort_keys=True)
        self.assertNotIn("None", encoded)
        self.assertNotIn("[]", encoded)

    def test_empty_input_families_have_explicit_empty_split_and_zero_denominator(self):
        result = audit_records([], [], [])
        self.assertEqual(result["counts"]["match_summary_rows"], 0)
        self.assertEqual(result["counts"]["raw_rows"], 0)
        self.assertEqual(result["counts"]["turn_rows"], 0)
        self.assertEqual(result["actor_component_split"]["eligible_matches"], 0)
        self.assertEqual(result["labelled_match_natural_prevalence"]["labelled_match_denominator"], 0)
        self.assertIsNone(result["labelled_match_natural_prevalence"]["ally"])
        self.assertEqual(result["shared_root_disjointness"]["status"], "not_established")


if __name__ == "__main__":
    unittest.main()
