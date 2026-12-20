# Contributor instructions

Read PLAN.md. Work on the highest-value implementation gap that is not already being delivered. Leave new work unassigned by default.

Extend the one maintained Engine. Implement mechanics once and connect them to legal candidates, transitions, simulation and the real decision consumer. Do not create parallel engines, duplicate registries or per-iteration copies.

Use evidence from the exact actor, response and turn. Preserve unknown, missing, null, zero and malformed values. Do not treat scenario counts as probabilities or historical choices as optimal labels.

The product is mechanics → model → authorized own-action product. Read-only preview is only a test mode. Never submit for another player; preserve the owner, fresh-turn, actor, legality, permission, transport and response checks in PLAN.md.

Do not spend implementation time on docs, checklists, status reports, handoffs, hash-only commits, branch-sync/restack PRs or validation-only reruns. Do not make ordinary documentation presence or wording a CI requirement.

Run tests proportional to the code changed. Trace actual consumers before deleting data or research; do not preserve or remove a file only because of its name or version suffix.

work together by using coauthoring and request change when appropriate.
work in parallel [issues] when available, do not let action jobs bottleneck.
