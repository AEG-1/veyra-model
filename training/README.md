# Training and model research

Training, self-play, evaluation and WPR code is separated under this area. The compact frozen R455 model is 7.1 KB pretty-printed (66 features); pure inference has been factored into `src/strategy/model_inference.js` so the browser decision bundle does not import the training pipeline.

Full R455 Gate A and R457 WPR receipts are retained in a separate local evidence package and are not embedded in the player decision target. R455 is marked `trained_and_frozen_synthetic_research_policy`, with source-domain authentication false and production eligibility false. New training remains blocked until Plan 06 pre-fit acceptance is met.

The GitHub repository currently has this folder contract only; the modular code and large receipts remain in the local handoff ZIPs pending source import.
