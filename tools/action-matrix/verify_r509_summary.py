#!/usr/bin/env python3
import json, pathlib, sys
p=pathlib.Path(__file__).with_name("R509_GITHUB_SUMMARY.json")
d=json.loads(p.read_text())
s=d["summary"]
checks={
 "schema": d["schema"]=="veyra.locked05.r509.github_summary.v1",
 "profiles_48": s["profiles"]==48 and len(d["profiles"])==48,
 "all_12_classes": len({x[0] for x in d["profiles"]})==12,
 "both_modes": {x[1] for x in d["profiles"]}=={"1v1","5v5"},
 "training_eligible_26": sum(bool(x[5]) for x in d["profiles"])==26,
 "ineligible_22": sum(not bool(x[5]) for x in d["profiles"])==22,
 "emitted_actions_919": sum(x[4] for x in d["profiles"])==919,
 "revive_probes_separate": s["dedicatedReviveProbeActionsNotIncludedInProfileTotal"]==3,
 "zero_tier0_roots": s["tier0RootsAdmitted"]==0,
 "no_model_fit": d["acceptance"]["modelFitAuthorized"] is False,
 "partial_not_source_verified": d["status"]=="PARTIAL_DIAGNOSTIC_MATRIX_NOT_SOURCE_VERIFIED",
 "raw_capture_unavailable": d["sourceArtifacts"]["r481RawCaptureAvailability"]["available"] is False
}
failed=[k for k,v in checks.items() if not v]
print(json.dumps({"status":"PASS" if not failed else "FAIL","checks":len(checks),"passed":len(checks)-len(failed),"failed":failed},indent=2))
sys.exit(1 if failed else 0)
