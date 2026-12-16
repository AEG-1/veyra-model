from __future__ import annotations
import importlib.util
import sys
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/historical_pvp_corpus/summarize_formula_path_crosswalk.py"
spec = importlib.util.spec_from_file_location("formula_crosswalk", SCRIPT)
assert spec and spec.loader
crosswalk = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = crosswalk
spec.loader.exec_module(crosswalk)

class FormulaCrosswalkTests(unittest.TestCase):
    @staticmethod
    def manifest():
        leaves = [f"leaf_{i:03}" for i in range(192)]
        names = leaves + sorted(crosswalk.SPECIAL)
        lp = {crosswalk.LOG_PREFIX + x: 10 for x in names}
        la = {crosswalk.LOG_PREFIX + x: crosswalk.FAMILY_ROWS["logs"] - 10 for x in names}
        lo = {crosswalk.LOG_PREFIX + x: 20 for x in leaves}
        lo[crosswalk.LOG_PREFIX + "{redacted_key}"] = 100
        pp = {crosswalk.RAW_PREFIX + x: (1 if i < 179 else 0) for i, x in enumerate(leaves)}
        sp = {crosswalk.RAW_PREFIX + x: 2 for x in leaves}
        for x in crosswalk.SPECIAL:
            pp[crosswalk.RAW_PREFIX + x] = 0
            sp[crosswalk.RAW_PREFIX + x] = 1
        rp = {k: pp.get(k, 0) + sp.get(k, 0) for k in set(pp) | set(sp)}
        ro = {crosswalk.RAW_PREFIX + x: 25 for x in leaves}
        ro[crosswalk.RAW_PREFIX + "{redacted_key}"] = 200
        def ctx(perspective, rows, presence, states):
            return {"perspective": perspective, "rows": rows, "field_path_row_presence": presence,
                    "field_path_absent_rows": {k: rows-v for k, v in presence.items()},
                    "field_path_value_states": states}
        logs = crosswalk.FAMILY_ROWS["logs"]
        player = {crosswalk.RAW_PREFIX + x: {"number:number_zero": 1} for x in leaves[:179]}
        spectator = {crosswalk.RAW_PREFIX + x: {"number:number_nonzero": 2} for x in leaves}
        return {
            "schema": "veyra.historical_pvp_corpus_manifest.v1",
            "archive": {"sha256": crosswalk.SOURCE_SHA, "compressed_bytes": crosswalk.ARCHIVE_BYTES,
                "declared_uncompressed_bytes": crosswalk.EXPANDED_BYTES, "actual_uncompressed_bytes_read": crosswalk.EXPANDED_BYTES,
                "crc_verified": True, "crc_verified_member_count": 20, "member_count": 20, "ndjson_shard_count": 20},
            "parser": {"version": "1.0.3"}, "coverage_report": {"sha256": crosswalk.REPORT_SHA},
            "totals": {"family_counts": crosswalk.FAMILY_ROWS, "valid_rows": sum(crosswalk.FAMILY_ROWS.values()), "malformed_rows": 0, "blank_lines": 0},
            "families": {
                "logs": {"rows": logs, "field_path_row_presence": lp, "field_path_absent_rows": la,
                    "field_path_occurrences": lo, "field_path_coverage_by_context": [ctx("unknown", logs, lp, {})]},
                "raw": {"rows": crosswalk.FAMILY_ROWS["raw"], "field_path_row_presence": rp, "field_path_occurrences": ro,
                    "field_path_coverage_by_context": [ctx("player", 56, pp, player), ctx("spectator", 42240, sp, spectator)]}
            }
        }

    def test_192_path_inventory_preserves_family_and_perspective_denominators(self):
        out = crosswalk.build(self.manifest(), "a" * 64)
        self.assertEqual(len(out["paths"]), 192)
        self.assertEqual(out["denominators"], {"logs": 7016751, "rawSnapshots": 42296,
            "rawPlayerSnapshots": 56, "rawSpectatorSnapshots": 42240, "namedScalarPaths": 192,
            "playerPerspectivePathsObserved": 179, "spectatorPathsObserved": 192})

    def test_nested_event_occurrences_are_not_snapshot_row_counts(self):
        out = crosswalk.build(self.manifest(), "b" * 64)
        row = out["paths"][0]
        self.assertEqual(row["rawSnapshotRowsPresent"], row["rawPlayerSnapshotRowsPresent"] + row["rawSpectatorSnapshotRowsPresent"])
        self.assertGreater(row["rawNestedLogOccurrences"], row["rawSnapshotRowsPresent"])
        self.assertEqual(row["supportStatus"], "not_claimed_from_path_presence")

    def test_array_and_dynamic_markers_are_separate_from_named_leaves(self):
        out = crosswalk.build(self.manifest(), "c" * 64)
        self.assertEqual({x["marker"] for x in out["specialMarkers"]}, crosswalk.SPECIAL)
        array = next(x for x in out["specialMarkers"] if x["marker"] == "attack_notes[]")
        self.assertIsNone(array["logValueOccurrences"])
        dynamic = next(x for x in out["specialMarkers"] if x["marker"] == "{redacted_key}")
        self.assertEqual(dynamic["logValueOccurrences"], 100)
        self.assertFalse(out["lexicalTriage"]["semanticTaxonomy"])

    def test_lexical_triage_respects_underscore_token_boundaries(self):
        self.assertEqual(crosswalk.classify("attack_core_effective")[0], "attack_defense_exchange")
        self.assertEqual(crosswalk.classify("frostfire_effect_duration")[0], "effect_lifecycle")

    def test_bad_source_denominator_and_missing_occurrence_fail(self):
        bad = self.manifest(); bad["archive"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "source archive identity mismatch"):
            crosswalk.build(bad, "d" * 64)
        bad = self.manifest(); bad["families"]["raw"]["field_path_coverage_by_context"][0]["rows"] = 55
        with self.assertRaisesRegex(ValueError, "player/spectator row counts mismatch"):
            crosswalk.build(bad, "e" * 64)
        bad = self.manifest(); del bad["families"]["logs"]["field_path_occurrences"][crosswalk.LOG_PREFIX + "leaf_000"]
        with self.assertRaisesRegex(ValueError, "missing separate occurrence count"):
            crosswalk.build(bad, "f" * 64)

if __name__ == "__main__":
    unittest.main()
