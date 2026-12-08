from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/historical_pvp_corpus/summarize_target_result_crosswalk.py"
spec = importlib.util.spec_from_file_location("target_result_crosswalk", SCRIPT)
assert spec and spec.loader
crosswalk = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = crosswalk
spec.loader.exec_module(crosswalk)


def context(rows, *, perspective="unknown", version=None, mode=None, presence=None, states=None, absent=None):
    presence = dict(presence or {})
    states = dict(states or {})
    absent = dict(absent or {})
    return {
        "rows": rows,
        "perspective": perspective,
        "version": version,
        "match_mode": mode,
        "field_path_row_presence": presence,
        "field_path_absent_rows": absent,
        "field_path_value_states": states,
    }


def make_manifest():
    cohorts = [
        ("0.5.2.0", "solo", 9_102, 1, 9_101, 10, 9_020, 92),
        ("0.5.2.0", "team", 1_089, 0, 1_089, 8, 1_087, 128),
        ("0.5.3.0", "solo", 18_671, 55, 18_616, 17, 16_023, 3_452),
        ("0.5.3.0", "team", 894, 15, 879, 6, 697, 604),
    ]
    match_contexts = []
    for version, mode, rows, nulls, strings, target_rows, damage_nonzero, damage_zero in cohorts:
        match_contexts.append(context(
            rows, version=version, mode=mode,
            presence={
                "d.ended": rows, "d.result": rows, "d.winner": strings,
                "d.skills[].target": target_rows,
                "d.roster.{redacted_key}.raw.damage_dealt": rows,
            },
            absent={"d.winner": nulls},
            states={
                "d.ended": {"boolean:boolean_false": nulls, "boolean:boolean_true": strings},
                "d.result": {"null:explicit_null": nulls, "string:nonempty_string": strings},
                "d.winner": {"string:nonempty_string": strings},
                "d.skills[].target": {"string:nonempty_string": target_rows},
                "d.roster.{redacted_key}.raw.damage_dealt": {
                    "number:number_nonzero": damage_nonzero, "number:number_zero": damage_zero,
                },
            },
        ))

    player = context(
        56, perspective="player",
        presence={
            "d.state.match.ended": 56,
            "d.state.match.winner_side": 56,
            "d.state.season_match.winner_side": 56,
            "d.state.me.skills[].target": 56,
            "d.state.teams.ally.players_by_num.{redacted_key}.damage_dealt": 56,
            "d.state.teams.enemy.players_by_num.{redacted_key}.damage_dealt": 56,
        },
        states={
            "d.state.match.ended": {"boolean:boolean_false": 14, "boolean:boolean_true": 42},
            "d.state.match.winner_side": {"string:empty_string": 14, "string:nonempty_string": 42},
            "d.state.season_match.winner_side": {"string:empty_string": 14, "string:nonempty_string": 42},
            "d.state.me.skills[].target": {"string:nonempty_string": 56},
            "d.state.teams.ally.players_by_num.{redacted_key}.damage_dealt": {
                "number:number_nonzero": 53, "number:number_zero": 6,
            },
            "d.state.teams.enemy.players_by_num.{redacted_key}.damage_dealt": {
                "number:number_nonzero": 53, "number:number_zero": 6,
            },
        },
    )
    spectator = context(
        42_240, perspective="spectator",
        presence={
            "d.state.match.ended": 42_240,
            "d.state.match.winner_side": 42_240,
            "d.state.season_match.winner_side": 42_240,
            "d.state.teams.ally.players_by_num.{redacted_key}.damage_dealt": 42_240,
            "d.state.teams.enemy.players_by_num.{redacted_key}.damage_dealt": 42_240,
        },
        states={
            "d.state.match.ended": {"boolean:boolean_false": 12_121, "boolean:boolean_true": 30_119},
            "d.state.match.winner_side": {"string:empty_string": 12_121, "string:nonempty_string": 30_119},
            "d.state.season_match.winner_side": {"string:empty_string": 12_121, "string:nonempty_string": 30_119},
            "d.state.teams.ally.players_by_num.{redacted_key}.damage_dealt": {
                "number:number_nonzero": 39_226, "number:number_zero": 3_380,
            },
            "d.state.teams.enemy.players_by_num.{redacted_key}.damage_dealt": {
                "number:number_nonzero": 38_488, "number:number_zero": 4_276,
            },
        },
    )
    logs_rows = 7_016_751
    target_rows = 1_557_675
    log_target_paths = [
        "d.derived.target", "d.derived.targetCls", "d.derived.targetLvl", "d.derived.targetSide"
    ]
    log_states = {
        path: ({"null:explicit_null": target_rows} if path.endswith("targetLvl")
               else {"string:nonempty_string": target_rows})
        for path in log_target_paths
    }
    logs = {
        "rows": logs_rows,
        "field_path_row_presence": {path: target_rows for path in log_target_paths},
        "field_path_occurrences": {path: target_rows for path in log_target_paths},
        "field_path_coverage_by_context": [context(
            logs_rows, presence={path: target_rows for path in log_target_paths}, states=log_states
        )],
    }
    turns_rows = 492_520
    turns = {
        "rows": turns_rows,
        "field_path_row_presence": {"d.me.skills[].target": 672},
        "field_path_occurrences": {"d.me.skills[].target": 5_376},
        "field_path_coverage_by_context": [context(
            turns_rows, presence={"d.me.skills[].target": 672},
            states={"d.me.skills[].target": {"string:nonempty_string": 672}},
        )],
    }

    match_presence = {
        "d.ended": 29_756, "d.result": 29_756, "d.winner": 29_685,
        "d.skills[].target": 41, "d.roster.{redacted_key}.raw.damage_dealt": 29_756,
    }
    raw_presence = {
        "d.state.match.ended": 42_296,
        "d.state.match.winner_side": 42_296,
        "d.state.season_match.winner_side": 42_296,
        "d.state.me.skills[].target": 56,
        "d.state.teams.ally.players_by_num.{redacted_key}.damage_dealt": 42_296,
        "d.state.teams.enemy.players_by_num.{redacted_key}.damage_dealt": 42_296,
    }
    raw_occurrences = {
        "d.state.match.ended": 42_296,
        "d.state.match.winner_side": 42_296,
        "d.state.season_match.winner_side": 42_296,
        "d.state.me.skills[].target": 448,
        "d.state.teams.ally.players_by_num.{redacted_key}.damage_dealt": 53_305,
        "d.state.teams.enemy.players_by_num.{redacted_key}.damage_dealt": 53_263,
    }
    matches = {
        "rows": 29_756,
        "field_path_row_presence": match_presence,
        "field_path_occurrences": {
            "d.ended": 29_756, "d.result": 29_756, "d.winner": 29_685,
            "d.skills[].target": 328, "d.roster.{redacted_key}.raw.damage_dealt": 75_310,
        },
        "field_path_coverage_by_context": match_contexts,
    }
    raw = {
        "rows": 42_296,
        "field_path_row_presence": raw_presence,
        "field_path_occurrences": raw_occurrences,
        "field_path_coverage_by_context": [player, spectator],
    }
    return {
        "schema": "veyra.historical_pvp_corpus_manifest.v1",
        "archive": {
            "sha256": crosswalk.SOURCE_SHA, "compressed_bytes": crosswalk.ARCHIVE_BYTES,
            "declared_uncompressed_bytes": 9_995_754_059, "actual_uncompressed_bytes_read": 9_995_754_059,
            "crc_verified": True, "crc_verified_member_count": 20, "member_count": 20, "ndjson_shard_count": 20,
        },
        "parser": {"version": "1.0.3"},
        "coverage_report": {"sha256": crosswalk.REPORT_SHA},
        "totals": {
            "family_counts": {"logs": 7_016_751, "matches": 29_756, "turns": 492_520, "raw": 42_296, "misc": 7},
            "valid_rows": 7_581_330, "malformed_rows": 0, "blank_lines": 0,
        },
        "families": {"matches": matches, "raw": raw, "logs": logs, "turns": turns},
    }


class TargetResultCrosswalkTests(unittest.TestCase):
    def test_match_results_preserve_cohort_and_null_absent_distinctions(self):
        result = crosswalk.build(make_manifest(), "a" * 64)
        self.assertEqual(len(result["matchResultByVersionAndMode"]), 4)
        self.assertEqual(sum(row["result"]["explicitNull"] for row in result["matchResultByVersionAndMode"]), 71)
        self.assertEqual(sum(row["winner"]["absent"] for row in result["matchResultByVersionAndMode"]), 71)
        self.assertTrue(all(row["contextMarginalsAlign"] for row in result["matchResultByVersionAndMode"]))
        self.assertTrue(all(not row["sameRowRelationshipProven"] for row in result["matchResultByVersionAndMode"]))

    def test_raw_player_and_spectator_contexts_stay_separate(self):
        result = crosswalk.build(make_manifest(), "b" * 64)
        rows = result["rawWinnerStateByPerspective"]
        self.assertEqual([(row["perspective"], row["rows"]) for row in rows], [("player", 56), ("spectator", 42_240)])
        self.assertEqual(rows[0]["ended"], {"false": 14, "true": 42})
        self.assertEqual(rows[1]["ended"], {"false": 12_121, "true": 30_119})
        self.assertTrue(all(not row["sameRowRelationshipProven"] for row in rows))

    def test_target_presence_occurrences_and_explicit_null_level(self):
        result = crosswalk.build(make_manifest(), "c" * 64)
        targets = result["targetPaths"]
        self.assertEqual(targets["matchSkillDescriptorTarget"]["nestedOrScalarOccurrences"], 328)
        self.assertEqual(targets["turnSkillDescriptorTarget"]["nestedOrScalarOccurrences"], 5_376)
        self.assertEqual(targets["rawPlayerSkillDescriptorTarget"]["nestedOrScalarOccurrences"], 448)
        self.assertEqual(targets["derivedLogTargetLevel"]["valueStateCounts"], {"null:explicit_null": 1_557_675})
        self.assertEqual(targets["derivedLogTarget"]["parentRowsWithoutPath"], 5_459_076)

    def test_aggregate_damage_paths_are_not_relabelled_as_event_results(self):
        result = crosswalk.build(make_manifest(), "d" * 64)
        damage = result["aggregateDamagePaths"]
        self.assertEqual(damage["matchRosterDamageDealt"]["nestedOrScalarOccurrences"], 75_310)
        self.assertEqual(damage["rawAllyRosterDamageDealt"]["nestedOrScalarOccurrences"], 53_305)
        self.assertEqual(damage["rawEnemyRosterDamageDealt"]["nestedOrScalarOccurrences"], 53_263)
        self.assertFalse(result["claims"]["historicalDamageToEventAttributionProven"])

    def test_result_marginal_mismatch_fails_closed(self):
        manifest = make_manifest()
        match = next(row for row in manifest["families"]["matches"]["field_path_coverage_by_context"]
                     if row.get("version") == "0.5.3.0" and row.get("match_mode") == "solo")
        match["field_path_absent_rows"]["d.winner"] = 54
        with self.assertRaisesRegex(ValueError, "winner presence/states do not reconcile"):
            crosswalk.build(manifest, "e" * 64)

    def test_target_level_must_remain_explicit_null(self):
        manifest = make_manifest()
        logs = manifest["families"]["logs"]["field_path_coverage_by_context"][0]
        logs["field_path_value_states"]["d.derived.targetLvl"] = {"number:number_zero": 1_557_675}
        with self.assertRaisesRegex(ValueError, "derived target level must remain explicit-null"):
            crosswalk.build(manifest, "f" * 64)

    def test_source_archive_pin_is_mandatory(self):
        manifest = make_manifest()
        manifest["archive"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "source archive identity mismatch"):
            crosswalk.build(manifest, "0" * 64)


if __name__ == "__main__":
    unittest.main()
