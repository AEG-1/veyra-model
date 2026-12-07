from __future__ import annotations

from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]
WORKFLOW_PATH = ROOT / ".github" / "workflows" / "verify-historical-pvp-lineage.yml"
ENGINE_WORKFLOW_PATH = ROOT / ".github" / "workflows" / "engine-validation.yml"


class TestAutomaticPrivacyWorkflow(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.workflow = WORKFLOW_PATH.read_text(encoding="utf-8")

    def test_no_manual_or_direct_push_trigger(self) -> None:
        trigger_block = self.workflow.split("permissions:", 1)[0]
        self.assertIn("workflow_run:", trigger_block)
        self.assertIn("pull_request:", trigger_block)
        self.assertNotIn("workflow_dispatch", trigger_block)
        self.assertNotIn("\n  push:", trigger_block)

    def test_waits_for_successful_first_main_engine_run(self) -> None:
        for required in (
            '"VEYRA Engine validation"',
            "github.event.workflow_run.path == '.github/workflows/engine-validation.yml'",
            "github.event.workflow_run.event == 'push'",
            "github.event.workflow_run.conclusion == 'success'",
            "github.event.workflow_run.head_branch == 'main'",
            "github.event.workflow_run.run_attempt == 1",
            "Enable automatic WP-A privacy-only scan",
        ):
            self.assertIn(required, self.workflow)

    def test_scans_only_the_pinned_existing_parquet_artifact(self) -> None:
        for required in (
            "run-id: 47816824681",
            "b517c73391f62faa79464558abb8dbaeb3dc956a",
            "veyra-historical-pvp-v1",
            "audit_raw_privacy.py",
            "timeout-minutes: 60",
            "veyra-historical-pvp-privacy-review",
        ):
            self.assertIn(required, self.workflow)
        self.assertNotIn(
            "python scripts/historical_pvp_corpus/verify_lineage.py",
            self.workflow,
        )

    def test_source_run_and_artifact_are_verified_before_download(self) -> None:
        for required in (
            '.head_sha == "b517c73391f62faa79464558abb8dbaeb3dc956a"',
            '.conclusion == "success"',
            '.name == "veyra-historical-pvp-v1"',
            ".expired == false",
        ):
            self.assertIn(required, self.workflow)

    def test_upstream_engine_workflow_identity_is_stable(self) -> None:
        engine_workflow = ENGINE_WORKFLOW_PATH.read_text(encoding="utf-8")
        self.assertIn("name: VEYRA Engine validation", engine_workflow)
        self.assertIn("  push:", engine_workflow)
        self.assertIn("    branches: [main, \"work/**\"]", engine_workflow)


if __name__ == "__main__":
    unittest.main()
