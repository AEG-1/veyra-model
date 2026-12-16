# Training and model research

Training, self-play, evaluation, WPR and opponent code is separated under this directory. The compact frozen R455 model is stored at `models/r455/model.json` (7,102 bytes; 66 features). Pure inference is factored into `src/strategy/model_inference.js` so the browser decision build does not import the training pipeline just to score candidates.

R455 remains a frozen synthetic research policy: source-domain authentication and production eligibility are false. The full R455 Gate A training receipt and R457 WPR receipt are audit materials, not runtime dependencies; they are intentionally excluded from this repository and retained in the separate evidence package referenced by the current manifest. Do not copy full receipts into `work/` or the player decision bundle.

## Plan 07 training and qualification

Training, pilot studies, calibration research and evaluation may proceed in parallel where the input domain and evidence are supported. Training completion is not model qualification, and a model's presence, smoke-test success or inference match is not acceptance evidence.

Plan 07 requires separate evidence for decision-policy quality, WPR predictive quality and integrated match/decision improvement. For WPR, report raw and calibrated Brier/skill, log loss/skill, fixed and adaptive ECE, calibration slope/intercept, reliability and discrimination, with natural prevalence, sample counts, exclusions, uncertainty and supported subgroup results. Keep actor, match and shared-root ancestry disjoint across development, model selection, calibration and untouched confirmation data.

Set sample floors and all numerical/uncertainty acceptance thresholds from pilot evidence for the declared scope, then freeze the protocol before evaluating untouched confirmatory data. Apply the full acceptance bar across every metric and subgroup: do not relax criteria to secure a pass or let a strong metric compensate for a failed one. WPR qualification, decision-policy qualification and integrated-quality qualification remain separate.

## Historical qualification code

`engine_selfplay_wpr_population_r419.js` and its R419/LOCKED-05 V2 evaluators are retained research implementations. Their permissive R419 defaults, fixed V2 thresholds and six-cell population/mode matrix are historical artifacts, **not Plan 07 acceptance criteria or default scope**. Do not use them to set successor thresholds or claim Plan 07 qualification. Preserve their historical receipts and provenance; develop any successor protocol from Plan 07 pilot evidence.

