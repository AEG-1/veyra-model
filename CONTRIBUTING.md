# Contributing to VEYRA

This is the human-facing GitHub contributor entry point. The detailed shared engineering and evidence workflow is maintained once in [AGENTS.md](AGENTS.md); product scope and acceptance are governed by [PLAN.md](PLAN.md).

Before starting, read [the operating instructions](AGENTS.md), check the single live dispatch queue [#492](https://github.com/AEG-1/veyra-model/issues/492), and use [the repository layout and consumer audit](docs/REPOSITORY_LAYOUT.md) before moving or removing paths.

**Evidence rule:** missing fields are not zero/false and do not stop offline research. Preserve source observations, create explicit alternative hypotheses from observed behavior/context, run each as a separate simulation, and report uncertainty. This research path never supplies live action permission: account/turn/target/legality/permission/write/reconciliation/release checks remain mandatory.

For code changes, extend the existing authoritative module, add focused tests, use the maintained build generator, and validate the exact PR head. A skipped check is not a pass. For historical-data analysis, cite the pinned input, full denominators and sanitized outputs; synthetic fixtures alone do not complete a data claim.

Keep changes coherent in one canonical issue/PR. Do not push directly to protected `main`. A PR should state its outcome, work thread, implementation, exact checks and remaining limitations.
