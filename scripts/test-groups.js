'use strict';

// Keep the fast, deterministic Node smoke contract grouped by the behavior it
// protects. Python historical-corpus suites remain attached to their scoped
// privacy, lineage and release workflow definitions.
const TEST_GROUPS = Object.freeze({
  mechanics: Object.freeze([
    'tests/shield-damage-formula-support.cjs',
    'tests/retaliation-formula-support.cjs',
    'tests/cost-resource-formula-support.cjs',
    'tests/engine-resource-transition-own-data-contract.cjs',
    'tests/mana-shield-input-formula-support.cjs',
    'tests/engine-rider-outcome-own-data-contract.cjs',
    'tests/exchange-participant-snapshot-formula-support.cjs',
    'tests/true-critical-observation-formula-support.cjs',
    'tests/advanced-retaliation-score-formula-support.cjs',
    'tests/healing-revive-formula-support.cjs',
    'tests/armor-penetration-formula-support.cjs',
    'tests/advanced-resource-alias-consistency.cjs',
    'tests/auxiliary-formula-observation-support.cjs',
    'tests/frostfire-state-boundary-r548.cjs',
    'tests/frostfire-profile-current-loadout-gate-r549.cjs',
    'tests/stun-duration-boundary.cjs',
    'tests/chaos-eruption-recipient-contract.cjs',
    'tests/cleric-passive-explicit-context.cjs',
    'tests/independent-sibling-audit-r514.cjs',
    'tests/independent-sibling-audit-5v5-r515.cjs',
    'tests/independent-sibling-audit-revive-r517.cjs',
    'tests/independent-sibling-audit-r182-pairs-r519.cjs',
    'tests/independent-sibling-audit-r182-classes-r520.cjs',
    'tests/independent-sibling-audit-r182-classes-r521.cjs',
    'tests/independent-sibling-audit-sanctified-breach-r523.cjs',
    'tests/independent-sibling-audit-aegis-intervention-r524.cjs',
    'tests/aegis-intervention-lifecycle-hypothesis-sensitivity.cjs',
    'tests/independent-sibling-audit-divine-barrier-r525.cjs',
    'tests/independent-sibling-audit-radiant-guard-r526.cjs',
    'tests/independent-sibling-audit-taunt-r182-r527.cjs',
    'tests/independent-sibling-audit-rampage-howl-r182-r528.cjs',
    'tests/independent-sibling-audit-elemental-dominion-r182-r529.cjs',
    'tests/independent-sibling-audit-spellbreaker-cut-r182-r531.cjs',
    'tests/independent-sibling-audit-mana-collapse-r182-r532.cjs',
    'tests/independent-sibling-audit-arcane-sacrifice-r182-r533.cjs',
    'tests/independent-sibling-audit-purifying-flame-r182-r534.cjs',
    'tests/independent-sibling-audit-meteor-sigil-r182-r535.cjs',
    'tests/independent-sibling-audit-black-sky-volley-r182-r536.cjs',
    'tests/independent-sibling-audit-poison-bloom-r182-r537.cjs',
    'tests/independent-sibling-audit-deadeye-release-r182-r538.cjs',
    'tests/independent-sibling-audit-skullsplitter-r182-r539.cjs',
    'tests/independent-sibling-audit-blessed-recovery-r182-r540.cjs',
    'tests/independent-sibling-audit-fireball-r182-r541.cjs',
    'tests/independent-sibling-audit-mirror-aegis-r182-r542.cjs',
    'tests/mirror-aegis-trigger-hypothesis-sensitivity.cjs',
    'tests/independent-sibling-audit-killer-instinct-r182-r543.cjs',
    'tests/independent-sibling-audit-venom-rend-r182-r544.cjs',
    'tests/independent-sibling-audit-judgment-seal-r182-r545.cjs',
    'tests/independent-sibling-audit-astral-cataclysm-r182-r546.cjs',
    'tests/judgment-seal-source-action-clock-r551.cjs',
  ]),
  'action-runtime': Object.freeze([
    'tests/terminal-state-contract.cjs',
    'tests/game-client-action-transport-r250-contract.cjs',
    'tests/current-viewer-token-cost-evidence.cjs',
    'tests/live-combat-stat-observation-r246-contract.cjs',
    'tests/game-client-log-observation-r246-contract.cjs',
    'tests/plan07-turn-cycle-observer-r439-contract.cjs',
    'tests/live-combat-resolution-r246-contract.cjs',
    'tests/live-hypothesis-decision-contract.cjs',
    'tests/live-mechanics-hypothesis-provider-contract.cjs',
    'tests/strategic-observable-hypothesis-scenario-r267.cjs',
    'tests/phase1-client-action-lifecycle-behavior.cjs',
    'tests/game-client-effects-field-state.cjs',
    'tests/game-client-state-roster-own-data-contract.cjs',
    'tests/headless-runtime-smoke.cjs'
  ]),
  'browser-userscript': Object.freeze([
    'tests/browser-decision-kernel-smoke.cjs',
    'tests/ui-panel-smoke.cjs',
    'tests/browser-shadow-host-smoke.cjs',
    'tests/browser-r249-turn-cycle-observation-contract.cjs',
    'tests/userscript-shadow-build-smoke.cjs',
    'tests/userscript-page-context-boundary-smoke.cjs'
  ]),
  'training-evaluation': Object.freeze([
    'tests/model-inference-equivalence.cjs',
    'tests/offline-provider-inventory-provenance.cjs',
    'tests/offline-action-domain-matrix-r509.cjs',
    'tests/offline-actor-loadout-manifest-r510.cjs',
    'tests/offline-scheduler-bound-root-r511.cjs',
    'tests/offline-synthetic-root-cluster-r512.cjs',
    'tests/offline-candidate-bridge-r550.cjs',
    'tests/feature-boundary-canaries-r513.cjs',
    'tests/offline-phase1-arbitrary-actor-root-provider-acceptance.cjs',
    'tests/plan07-action-policy-evaluation.cjs',
    'tests/engine-selfplay-wpr-root-matrix-r419.cjs',
    'tests/plan07-simulator-root-provenance-r557.cjs',
    'tests/plan07-stage-d-r557-split-feasibility.cjs',
    'tests/plan07-named-action-policy-baselines.cjs',
    'tests/plan07-stage-d-one-cell-integration.cjs',
    'tests/plan07-stage-d-training-runner-contract.cjs',
    'tests/candidate-wpr-budget-contract-r274.cjs',
    'tests/plan07-candidate-coverage-draft-r489.cjs',
    'tests/plan07-model-selection-readiness-r494.cjs'
  ]),
  'historical-data': Object.freeze([
    'tests/raw-event-actor-target-skill-crosswalk.cjs'
  ]),
  'repository-build-integrity': Object.freeze([
    'tests/repository-structure-audit.cjs',
    'tests/build-release-plan07-contract.cjs',
    'tests/engine-validation-path-routing.cjs',
    'tests/test-group-runner-contract.cjs',
    'tests/source-manifest-refresh-contract.cjs',
    'tests/dispatch-comment-retention-contract.cjs'
  ])
});

const TEST_GROUP_ORDER = Object.freeze(Object.keys(TEST_GROUPS));

module.exports = { TEST_GROUPS, TEST_GROUP_ORDER };
