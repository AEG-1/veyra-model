from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "historical_pvp_corpus"))

from summarize_raw_embedded_formula_paths import (
    FORMULA_PREFIX, FORMULA_ROOT_MEMBER, NON_SCALAR_FORMULA_MEMBERS,
    NAMED_ARRAY_FORMULA_MEMBERS, FormulaPathCensusError, build_report,
    read_canonical_crosswalk_members, reconcile_canonical_crosswalk_documents,
    render_markdown,
)

FIXTURE_PATH = ROOT / "tests" / "fixtures" / "raw_embedded_formula_member_types_v1.json"


def pinned_formula_member_type_fixture():
    fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    if fixture.get("schema") != "veyra.raw_embedded_formula_member_types_fixture.v1":
        raise AssertionError("unexpected pinned sanitized member/type fixture schema")
    return fixture


def report_fields_from_fixture(fixture):
    fields = []
    typed_members = [(fixture["formula_root"]["member"], fixture["formula_root"]["json_type"])]
    typed_members.extend((item["member"], item["json_type"]) for item in fixture["named_array_parents"])
    for json_type, members in fixture["scalar_members_by_type"].items():
        typed_members.extend((member, json_type) for member in members)
    typed_members.extend((item["member"], item["json_type"]) for item in fixture["array_item_markers"])
    typed_members.append((fixture["redacted_dynamic_member"]["member"], fixture["redacted_dynamic_member"]["json_type"]))
    shape_for_type = {
        "array": "nonempty_array",
        "boolean": "boolean_false",
        "number": "number_zero",
        "object": "nonempty_object",
        "string": "nonempty_string",
    }
    for member, json_type in typed_members:
        fields.append({
            "member": member,
            "value_type_counts": {json_type: 1},
            "value_shape_counts": {shape_for_type[json_type]: 1},
            "rows_present": 1,
            "rows_absent": 0,
            "value_occurrences": 1,
        })
    return fields


def field(path, types, shapes, *, rows=2, present=1):
    return {
        "path": path, "row_denominator": rows, "rows_present": present,
        "rows_absent": rows - present, "value_occurrences": sum(shapes.values()),
        "value_type_counts": types, "value_shape_counts": shapes,
    }


def receipt(fields, *, rows=2):
    return {
        "schema": "veyra.historical_pvp_raw_misc_schema_presence.v1",
        "source": {
            "workflow_run_id": 47816824681,
            "source_archive_sha256": "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3be0053",
            "parser_manifest_sha256": "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72",
            "source_head_sha": "b517c73391f62faa79464558abb8dbaeb3dc956a",
            "analysis_code_sha256": "5f2aa9ae201a71b2fcc22efcc14841abb3b471e68ee2387b8b42982dd25074f1",
            "family_files": {"raw": {"rows": rows, "bytes": 1, "sha256": "fixture"}},
        },
        "scope": {
            "raw_values_emitted": False, "identifiers_or_names_emitted": False,
            "field_path_inventory_truncated": False,
            "unknown_or_dynamic_object_keys": "collapsed_to_{redacted_key}",
        },
        "families": {"raw": {
            "rows": rows, "observed_field_path_count": len(fields),
            "field_paths_truncated": False, "field_paths": fields,
        }},
    }


class RawEmbeddedFormulaPathTests(unittest.TestCase):
    def test_complete_path_inventory_preserves_row_and_occurrence_denominators(self):
        fields = [
            field(FORMULA_PREFIX, {"object": 4}, {"nonempty_object": 4}, rows=2, present=2),
            field(FORMULA_PREFIX + ".amount", {"number": 5}, {"number_zero": 2, "number_positive": 3}, rows=2, present=2),
            field(FORMULA_PREFIX + ".notes", {"array": 2}, {"empty_array": 1, "nonempty_array": 1}, rows=2, present=2),
            field(FORMULA_PREFIX + ".notes[]", {"string": 3}, {"nonempty_string": 3}, rows=2, present=1),
            field(FORMULA_PREFIX + ".{redacted_key}", {"number": 4}, {"number_zero": 4}, rows=2, present=2),
        ]
        result = build_report(receipt(fields), verify_pinned=False)
        self.assertEqual(result["summary"]["rows"], 2)
        self.assertEqual(result["summary"]["field_path_count_including_root"], 5)
        self.assertEqual(result["summary"]["leaf_member_path_count"], 4)
        self.assertEqual(result["summary"]["formula_object_rows_present"], 2)
        self.assertEqual(result["summary"]["formula_object_nested_occurrences"], 4)
        self.assertEqual(result["summary"]["paths_with_redacted_dynamic_member"], 1)
        self.assertEqual(result["summary"]["redacted_member_value_occurrences"], 4)
        note = next(item for item in result["field_paths"] if item["member"] == "notes[]")
        self.assertEqual(note["rows_present"], 1)
        self.assertEqual(note["value_occurrences"], 3)
        markdown = render_markdown(result)
        self.assertIn("rows-present", markdown)
        self.assertIn("notes[]", markdown)

    def test_unredacted_dynamic_names_are_rejected(self):
        fields = [
            field(FORMULA_PREFIX, {"object": 1}, {"nonempty_object": 1}, rows=1, present=1),
            field(FORMULA_PREFIX + ".player-9988", {"string": 1}, {"nonempty_string": 1}, rows=1, present=1),
        ]
        with self.assertRaisesRegex(FormulaPathCensusError, "non-schema character"):
            build_report(receipt(fields, rows=1), verify_pinned=False)

    def test_unexpected_path_or_type_label_fails_closed(self):
        fields = [
            field(FORMULA_PREFIX, {"object": 1}, {"nonempty_object": 1}, rows=1, present=1),
            field(FORMULA_PREFIX + ".private player", {"string": 1}, {"nonempty_string": 1}, rows=1, present=1),
        ]
        with self.assertRaisesRegex(FormulaPathCensusError, "non-schema character"):
            build_report(receipt(fields, rows=1), verify_pinned=False)
        fields[1]["path"] = FORMULA_PREFIX + ".amount"
        fields[1]["value_type_counts"] = {"private_type": 1}
        with self.assertRaisesRegex(FormulaPathCensusError, "unexpected JSON type"):
            build_report(receipt(fields, rows=1), verify_pinned=False)

    def test_denominator_and_occurrence_counts_must_reconcile(self):
        bad = [
            field(FORMULA_PREFIX, {"object": 1}, {"nonempty_object": 1}, rows=2, present=1),
            field(FORMULA_PREFIX + ".amount", {"number": 1}, {"number_positive": 1}, rows=2, present=1),
        ]
        bad[1]["rows_absent"] = 0
        with self.assertRaisesRegex(FormulaPathCensusError, "row-presence denominator"):
            build_report(receipt(bad), verify_pinned=False)
        bad = [
            field(FORMULA_PREFIX, {"object": 1}, {"nonempty_object": 1}, rows=1, present=1),
            field(FORMULA_PREFIX + ".amount", {"number": 2}, {"number_positive": 1}, rows=1, present=1),
        ]
        with self.assertRaisesRegex(FormulaPathCensusError, "nested occurrence counts"):
            build_report(receipt(bad, rows=1), verify_pinned=False)

    def test_dynamic_keys_must_use_single_fixed_redaction_marker(self):
        fields = [
            field(FORMULA_PREFIX, {"object": 1}, {"nonempty_object": 1}, rows=1, present=1),
            field(FORMULA_PREFIX + ".{other_key}", {"number": 1}, {"number_zero": 1}, rows=1, present=1),
        ]
        with self.assertRaisesRegex(FormulaPathCensusError, "must remain redacted"):
            build_report(receipt(fields, rows=1), verify_pinned=False)

    def test_non_formula_paths_are_excluded(self):
        fields = [
            field(FORMULA_PREFIX, {"object": 1}, {"nonempty_object": 1}, rows=1, present=1),
            field("d.state.new_logs[].details.kind", {"string": 1}, {"nonempty_string": 1}, rows=1, present=1),
        ]
        result = build_report(receipt(fields, rows=1), verify_pinned=False)
        self.assertEqual([item["path"] for item in result["field_paths"]], [FORMULA_PREFIX])

    def test_malformed_path_separators_are_rejected_not_normalized(self):
        for malformed in (
            FORMULA_PREFIX + "..amount",
            FORMULA_PREFIX + ".amount.",
            FORMULA_PREFIX + ".amount..nested",
        ):
            fields = [
                field(FORMULA_PREFIX, {"object": 1}, {"nonempty_object": 1}, rows=1, present=1),
                field(malformed, {"number": 1}, {"number_zero": 1}, rows=1, present=1),
            ]
            with self.subTest(path=malformed):
                with self.assertRaisesRegex(FormulaPathCensusError, "invalid separator"):
                    build_report(receipt(fields, rows=1), verify_pinned=False)

    def test_source_scope_must_be_aggregate_only(self):
        payload = receipt([field(FORMULA_PREFIX, {"object": 1}, {"nonempty_object": 1}, rows=1, present=1)], rows=1)
        payload["scope"]["raw_values_emitted"] = True
        with self.assertRaisesRegex(FormulaPathCensusError, "not explicitly aggregate-only"):
            build_report(payload, verify_pinned=False)


    def test_independent_receipt_fixture_pins_190_scalars_two_arrays_and_markers(self):
        fixture = pinned_formula_member_type_fixture()
        scalar_counts = {key: len(value) for key, value in fixture["scalar_members_by_type"].items()}
        self.assertEqual(scalar_counts, {"number": 178, "boolean": 4, "string": 8})
        self.assertEqual(sum(scalar_counts.values()), 190)
        self.assertEqual(
            {(item["member"], item["json_type"]) for item in fixture["named_array_parents"]},
            {("attack_notes", "array"), ("defense_notes", "array")},
        )
        self.assertEqual(
            {(item["member"], item["json_type"]) for item in fixture["array_item_markers"]},
            {("attack_notes[]", "string"), ("defense_notes[]", "string")},
        )
        self.assertEqual(fixture["formula_root"], {"member": FORMULA_ROOT_MEMBER, "json_type": "object"})
        self.assertEqual(
            fixture["redacted_dynamic_member"],
            {"member": "{redacted_key}", "json_type": "number"},
        )
        self.assertEqual(len(report_fields_from_fixture(fixture)), 196)

    def test_all_192_named_documented_paths_map_to_one_document_with_types_preserved(self):
        fixture = pinned_formula_member_type_fixture()
        member_to_document, documents = read_canonical_crosswalk_members(ROOT / "docs")
        report = {"field_paths": report_fields_from_fixture(fixture)}
        result = reconcile_canonical_crosswalk_documents(report, docs_root=ROOT / "docs")

        scalar_members = {
            member for members in fixture["scalar_members_by_type"].values() for member in members
        }
        array_members = {item["member"] for item in fixture["named_array_parents"]}
        expected_documented = scalar_members | array_members
        self.assertEqual(result["status"], "verified")
        self.assertEqual(result["named_scalar_leaf_count"], 190)
        self.assertEqual(result["named_scalar_leaves_crosswalked"], 190)
        self.assertEqual(result["named_array_parent_path_count"], 2)
        self.assertEqual(result["named_array_parent_paths_crosswalked"], 2)
        self.assertEqual(result["named_documented_path_count"], 192)
        self.assertEqual(result["named_documented_paths_crosswalked"], 192)
        self.assertEqual(result["document_count"], 15)
        self.assertEqual(sum(doc["named_documented_path_count"] for doc in documents), 192)
        self.assertEqual(set(member_to_document), expected_documented)
        self.assertEqual(result["missing_named_documented_paths"], 0)
        self.assertEqual(result["unexpected_document_paths"], 0)
        self.assertEqual(result["duplicate_document_memberships"], 0)
        self.assertFalse(result["membership_is_semantic_or_formula_parity_evidence"])

        by_member = {item["member"]: item for item in report["field_paths"]}
        for member, document in member_to_document.items():
            self.assertEqual(by_member[member]["canonical_crosswalk_document"], document)
        self.assertEqual(
            NAMED_ARRAY_FORMULA_MEMBERS,
            {"attack_notes", "defense_notes"},
        )
        self.assertTrue(NAMED_ARRAY_FORMULA_MEMBERS.issubset(NON_SCALAR_FORMULA_MEMBERS))
        self.assertEqual(
            {("attack_notes", "array"), ("defense_notes", "array")},
            {(item["member"], next(iter(item["value_type_counts"]))) for item in report["field_paths"]
             if item["member"] in NAMED_ARRAY_FORMULA_MEMBERS},
        )
        for member in (
            FORMULA_ROOT_MEMBER, "attack_notes[]", "defense_notes[]", "{redacted_key}"
        ):
            self.assertIsNone(by_member[member]["canonical_crosswalk_document"])

        markdown = render_markdown({
            "summary": {"rows": 42_296, "field_path_count_including_root": 196,
                        "leaf_member_path_count": 195, "formula_object_rows_present": 9_393,
                        "formula_object_rows_absent": 32_903, "formula_object_nested_occurrences": 297_522,
                        "path_counts_by_json_type": {"array": 2}, "distinct_type_shape_signature_count": 11,
                        "paths_with_redacted_dynamic_member": 1, "redacted_member_value_occurrences": 1_152_336},
            "input_receipt": {"artifact_id": 1, "workflow_run_id": 2, "input_json_sha256": "x",
                              "source_workflow_run_id": 3, "raw_file_rows": 42_296, "raw_file_bytes": 1,
                              "raw_file_sha256": "x", "source_archive_sha256": "x",
                              "parser_manifest_sha256": "x", "schema_analyzer_sha256": "x"},
            "field_paths": report["field_paths"],
            "canonical_crosswalk_reconciliation": result,
            "limitations": [],
        })
        self.assertIn("Canonical per-path documentation reconciliation", markdown)
        self.assertIn("190 named scalar leaves", markdown)
        self.assertIn("2 named array-valued parents", markdown)
        self.assertIn("192 named documented paths", markdown)
        self.assertIn("Canonical crosswalk document", markdown)
        self.assertIn(member_to_document[sorted(member_to_document)[0]], markdown)

    def test_array_valued_parent_cannot_be_counted_as_a_scalar_leaf(self):
        fixture = pinned_formula_member_type_fixture()
        report = {"field_paths": report_fields_from_fixture(fixture)}
        attack = next(item for item in report["field_paths"] if item["member"] == "attack_notes")
        attack["value_type_counts"] = {"number": 1}
        with self.assertRaisesRegex(FormulaPathCensusError, "attack_notes: named array parent must have JSON type array"):
            reconcile_canonical_crosswalk_documents(report, docs_root=ROOT / "docs")

    def test_array_item_and_redacted_dynamic_markers_keep_pinned_types(self):
        fixture = pinned_formula_member_type_fixture()
        report = {"field_paths": report_fields_from_fixture(fixture)}
        attack_item = next(item for item in report["field_paths"] if item["member"] == "attack_notes[]")
        attack_item["value_type_counts"] = {"number": 1}
        with self.assertRaisesRegex(FormulaPathCensusError, "array-item marker must have JSON type string"):
            reconcile_canonical_crosswalk_documents(report, docs_root=ROOT / "docs")

        report = {"field_paths": report_fields_from_fixture(fixture)}
        dynamic = next(item for item in report["field_paths"] if item["member"] == "{redacted_key}")
        dynamic["value_type_counts"] = {"string": 1}
        with self.assertRaisesRegex(FormulaPathCensusError, "redacted dynamic marker must retain JSON type number"):
            reconcile_canonical_crosswalk_documents(report, docs_root=ROOT / "docs")

    def test_scalar_replacement_cannot_satisfy_required_array_parent_membership(self):
        fixture = pinned_formula_member_type_fixture()
        report = {"field_paths": report_fields_from_fixture(fixture)}
        report["field_paths"] = [item for item in report["field_paths"] if item["member"] != "attack_notes"]
        report["field_paths"].append({
            "member": "replacement_scalar", "value_type_counts": {"number": 1},
        })
        with self.assertRaisesRegex(FormulaPathCensusError, "must contain both named array-valued parents"):
            reconcile_canonical_crosswalk_documents(report, docs_root=ROOT / "docs")

    def test_document_reconciliation_fails_when_a_named_scalar_leaf_is_missing(self):
        fixture = pinned_formula_member_type_fixture()
        report = {"field_paths": report_fields_from_fixture(fixture)}
        missing_member = fixture["scalar_members_by_type"]["number"][0]
        report["field_paths"] = [item for item in report["field_paths"] if item["member"] != missing_member]
        with self.assertRaisesRegex(FormulaPathCensusError, "exactly 190 named scalar leaves"):
            reconcile_canonical_crosswalk_documents(report, docs_root=ROOT / "docs")

    def test_document_reconciliation_fails_on_duplicate_raw_member(self):
        fixture = pinned_formula_member_type_fixture()
        report = {"field_paths": report_fields_from_fixture(fixture)}
        report["field_paths"].append(dict(report["field_paths"][1]))
        with self.assertRaisesRegex(FormulaPathCensusError, "contains duplicates"):
            reconcile_canonical_crosswalk_documents(report, docs_root=ROOT / "docs")


if __name__ == "__main__":
    unittest.main(verbosity=2)
