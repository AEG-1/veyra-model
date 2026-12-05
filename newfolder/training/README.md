# Training and model research

Training/evaluation code is separated from the core Engine and browser decision bundle. The R455 model artifact is stored in `models/r455/model.json` (7,102 bytes pretty-printed; 66 features). The pure inference/validation routine is factored into `src/strategy/model_inference.js` so a player decision build does not import the training pipeline just to score candidates.

Self-play/training, split, evaluation and WPR code lives under `training/pipeline`, `training/evaluation` and `training/wpr`. The full Gate A receipt is under `receipts/`; it and the separate WPR qualification receipt are not dependencies of `dist/veyra-player-decision-kernel-r508.js`.

R455 remains a frozen synthetic research policy. The stored receipt records `sourceDomainAuthenticated: false` and `productionSubmissionEligible: false`; it is not a qualified production policy. New training remains blocked until all Plan 06 pre-fit acceptance conditions pass. Do not treat successful model inference or a compact model file as qualification evidence.
