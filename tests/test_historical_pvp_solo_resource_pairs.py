import unittest

from scripts.historical_pvp_corpus.analyze_pinned_solo_resource_pairs import (
    MANIFEST_SHA, CLASSES, CONTROL, analyze, match_index, token,
)


def match_record(match_id, ally_class="Paladin", enemy_class="Warrior", logs_seen=2, logs_complete=True):
    return {"d": {
        "matchId": match_id, "mode": "solo", "logsComplete": logs_complete, "logsSeen": logs_seen,
        "roster": {
            "ally-slot": {"cls": ally_class, "side": "ally", "raw": {"key": "ally-key"}},
            "enemy-slot": {"cls": enemy_class, "side": "enemy", "raw": {"key": "enemy-key"}},
        },
    }}


def log_record(match_id, log_id, actor_key, side, skill, kind, formula=None, turn=1, timestamp="t1"):
    actor = {"key": actor_key}
    if side is not None:
        actor["side"] = side
    return {"d": {
        "matchId": match_id, "logId": log_id, "turnNo": turn, "dt": timestamp,
        "kind": kind,
        "details": {
            "kind": "action_detail" if kind == "attack" else "resource_detail",
            "actor": actor,
            "skill": {"name": skill}, "formula": formula,
        },
    }}


def transition(resource="Oath", before=0, consumed=0, after=25, maximum=100):
    return {"resource": resource, "before": before, "consumed_before_gain": consumed, "after": after, "max": maximum}


def fixture(incomplete_warrior_log=False):
    matches, logs = [], []
    for index in range(74):
        match_id = "control-match-{}".format(index)
        extra = 2 if index in (0, 1) else 0
        matches.append(match_record(match_id, logs_seen=2 + extra))
        logs.extend([
            log_record(match_id, 1, "ally-key", None, CONTROL[1], "resource", transition(CONTROL[2])),
            log_record(match_id, 2, "ally-key", "ally", CONTROL[1], "attack"),
        ])
        if index == 0:
            logs.extend([
                log_record(match_id, 3, "ally-key", None, CONTROL[1], "resource", transition(CONTROL[2]), turn=2, timestamp="t2"),
                log_record(match_id, 4, "ally-key", "ally", CONTROL[1], "attack", turn=2, timestamp="t2"),
            ])
    # Warrior contributes a wrong-transition adjacent control, not an exact pair.
    warrior_match = "control-match-1"
    logs.extend([
        log_record(warrior_match, 3, "enemy-key", "enemy", "Slash", "resource", transition("Rage", before=10), turn=3, timestamp="warrior"),
        log_record(warrior_match, 4, "enemy-key", "enemy", "Slash", "attack", turn=3, timestamp="warrior"),
    ])
    if incomplete_warrior_log:
        for row in matches:
            if row["d"]["matchId"] == warrior_match:
                row["d"]["logsComplete"] = False
    matches.append(match_record("cleric-match", "Cleric", "Paladin", logs_seen=2))
    logs.extend([
        log_record("cleric-match", 1, "ally-key", None, "Judgment Seal", "resource", transition("Grace")),
        log_record("cleric-match", 2, "ally-key", "ally", "Judgment Seal", "attack"),
    ])
    return matches, logs


class BoundedSoloPairTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import json
        from pathlib import Path
        cls.book = json.loads(Path("data/skill_book.json").read_text(encoding="utf-8"))

    def run_fixture(self, incomplete=False, boolean_transition=False):
        matches, logs = fixture(incomplete)
        if boolean_transition:
            for row in logs:
                details = row["d"].get("details", {})
                if row["d"].get("matchId") == "cleric-match" and row["d"].get("kind") == "resource":
                    details["formula"]["before"] = False
        scan = {
            "archive_sha256": "3" * 64,
            "logs_parquet_sha256": "1" * 64,
            "matches_parquet_sha256": "2" * 64,
            "selected_source_shard_rows": len(logs),
            "selected_row_groups": 2,
            "total_log_row_groups": 20,
            "selected_match_summary_rows": 75,
            "total_match_summary_rows": 120,
        }
        return analyze(matches, logs, self.book, scan)

    def test_r188_positive_control_and_class_scoped_pairs(self):
        result = self.run_fixture()
        self.assertEqual(result["r188_positive_control"]["qualifying_pairs"], 75)
        self.assertEqual(result["r188_positive_control"]["unique_matches"], 74)
        self.assertEqual(result["target_classes"]["Cleric"]["pair_disposition"], "supported_candidate_found")
        self.assertEqual(result["target_classes"]["Cleric"]["qualifying_resource_action_pair_count"], 1)
        self.assertEqual(result["target_classes"]["Warrior"]["pair_disposition"], "no_qualifying_pair_in_pinned_evidence")
        self.assertEqual(result["target_classes"]["Warrior"]["nonqualifying_or_nonadjacent_control_count"], 1)
        self.assertFalse(result["scope"]["candidate_coverage_receipt_created"])
        self.assertFalse(result["scope"]["training_or_later_partition_accessed"])

    def test_incomplete_logs_do_not_produce_a_negative(self):
        result = self.run_fixture(incomplete=True)
        self.assertEqual(result["target_classes"]["Warrior"]["pair_disposition"], "not_measurable_from_pinned_window")
        self.assertEqual(result["target_classes"]["Warrior"]["incomplete_or_unverified_log_match_count"], 1)

    def test_duplicate_match_ids_remain_excluded_after_three_or_more_rows(self):
        duplicate = match_record("duplicate-key")
        distinct = match_record("distinct-key")
        for records in (
            [duplicate, duplicate, duplicate, distinct],
            [duplicate, distinct, duplicate, duplicate],
            [duplicate, duplicate, distinct, duplicate],
        ):
            indexed, counts = match_index(records)
            self.assertNotIn(token("duplicate-key"), indexed,
                             "a tombstoned ambiguous match ID must never be reinserted")
            self.assertIn(token("distinct-key"), indexed)
            self.assertGreaterEqual(counts["duplicate_match_keys"], 2)

    def test_duplicate_identity_is_detected_before_mode_and_roster_filters(self):
        valid = match_record("same-identity")
        team = match_record("same-identity")
        team["d"]["mode"] = "team"
        invalid_roster = match_record("same-identity")
        invalid_roster["d"]["roster"]["third"] = {
            "cls": "Mage", "side": "ally", "raw": {"key": "third"}
        }

        # Both orderings matter: neither a non-solo row nor an invalid-roster
        # row may be ignored when deciding whether a match ID is ambiguous.
        scenarios = (
            ([team, match_record("same-identity")], "team row before solo row"),
            ([match_record("same-identity"), team], "team row after solo row"),
            ([invalid_roster, match_record("same-identity")], "invalid roster before solo row"),
            ([match_record("same-identity"), invalid_roster], "invalid roster after solo row"),
            ([team, invalid_roster, match_record("same-identity")],
             "multiple nonqualifying rows before a solo row"),
            ([match_record("same-identity"), team, match_record("same-identity")],
             "a later solo row after a team collision"),
        )
        for records, label in scenarios:
            with self.subTest(order=label):
                indexed, counts = match_index(records)
                self.assertNotIn(
                    token("same-identity"), indexed,
                    "duplicate summary identity must be tombstoned before filters: " + label,
                )
                self.assertGreaterEqual(counts["duplicate_match_keys"], 1)

    def test_typed_keys_do_not_coerce_and_roster_must_be_solo(self):
        self.assertNotEqual(token(17), token("17"))
        self.assertIsNone(token(True))
        team = match_record("team")
        team["d"]["mode"] = "team"
        self.assertEqual(match_index([team])[0], {})
        extra = match_record("extra")
        extra["d"]["roster"]["third"] = {"cls": "Mage", "side": "ally", "raw": {"key": "third"}}
        self.assertEqual(match_index([extra])[0], {})

    def test_boolean_zero_is_not_accepted_as_exact_resource_value(self):
        result = self.run_fixture(boolean_transition=True)
        self.assertEqual(result["source"]["archive_sha256"], "3" * 64)
        self.assertEqual(result["source"]["manifest_sha256"], MANIFEST_SHA)
        self.assertEqual(result["target_classes"]["Cleric"]["qualifying_resource_action_pair_count"], 0)
        self.assertEqual(result["target_classes"]["Cleric"]["nonqualifying_or_nonadjacent_control_count"], 1)
        self.assertEqual(result["window"]["capture_parts"], list(range(1, 14)))
        self.assertEqual(CLASSES, ("Cleric", "Hunter", "Mage", "Warrior"))


if __name__ == "__main__":
    unittest.main()
