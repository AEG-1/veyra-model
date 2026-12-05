# Training and model research

Training, self-play, evaluation, WPR and opponent code is separated under this directory. The compact frozen R455 model is stored at `models/r455/model.json` (7,102 bytes; 66 features). Pure inference is factored into `src/strategy/model_inference.js` so the browser decision build does not import the training pipeline just to score candidates.

R455 remains a frozen synthetic research policy: source-domain authentication and production eligibility are false. The full R455 Gate A training receipt and R457 WPR receipt are audit materials, not runtime dependencies; they are intentionally excluded from this repository and retained in the separate evidence package referenced by the current manifest. Do not copy full receipts into `work/` or the player decision bundle.

New training, calibration or promotion remains blocked until the applicable Plan 06 pre-fit and qualification requirements are met. The code's presence, smoke-test success or a model inference match does not qualify a model.
