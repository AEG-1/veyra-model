'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { auditRepository, parseBuildTargets, resolveImport, renderMarkdown, escapeMarkdownTableCell } = require('../scripts/audit-repository-structure.js');

const report = auditRepository();

const repositoryRoot = path.resolve(__dirname, '..');
const agentInstructions = fs.readFileSync(path.join(repositoryRoot, 'AGENTS.md'), 'utf8');
const operatingPlan = fs.readFileSync(path.join(repositoryRoot, 'PLAN.md'), 'utf8');

assert.ok(agentInstructions.startsWith('# VEYRA contributor guide'));
assert.ok(agentInstructions.includes('PLAN.md defines product acceptance and release authority'));
assert.ok(agentInstructions.includes('#492 is the stable priority/ownership index'));
assert.ok(agentInstructions.includes('Do not preload full issue histories'));
assert.ok(agentInstructions.includes('Missing server proof for an inferred mechanic is not a reason to stop'));
assert.ok(agentInstructions.includes('implement bounded alternatives from the same starting state'));
assert.ok(agentInstructions.includes('each world may derive its own candidate set, availability and consequences'));
assert.ok(agentInstructions.includes('Compare candidate possibilities across worlds'));
assert.ok(agentInstructions.includes('one accountable owner and one canonical PR per deliverable'));
assert.ok(agentInstructions.includes('Never create a [VALIDATION ONLY] carrier PR just to run CI'));
assert.ok(agentInstructions.includes('Never create a [RESTACK ONLY] PR just to merge a parent into a child'));
assert.ok(agentInstructions.includes('Do not copy the commit diary, file inventory, head SHA or repeated CI run list'));
assert.ok(agentInstructions.includes('Issue bodies are stable contracts'));
assert.ok(agentInstructions.includes('#492 is a stable dispatch map, not a scratchpad'));
assert.ok(agentInstructions.includes('discovers **all open repository issues and PRs dynamically**'));
assert.ok(agentInstructions.includes('six per open issue, two per contributor'));
assert.ok(agentInstructions.includes('prune PR conversation comments, formal reviews or inline review threads'));
assert.ok(agentInstructions.includes('both <!-- veyra-current-state --> and <!-- veyra-dispatch-keep -->'));
assert.ok(agentInstructions.includes('Verify actual connector permissions'));
assert.ok(agentInstructions.includes('A skipped check is not a pass'));
assert.ok(!agentInstructions.includes('issues/148'));
assert.ok(agentInstructions.includes('Avoid artificial one-file, one-field, one-skill or checklist PRs'));
assert.ok(agentInstructions.includes('Routine implementation progress belongs in commits and PR checks'));
assert.ok(agentInstructions.includes('PR discussions remain intact for the lifetime of the PR and become a closed archive afterward'));

const exactHeadValidationWorkflows = [
  '.github/workflows/engine-validation.yml',
  '.github/workflows/plan07-stage-d-training.yml',
  '.github/workflows/repository-consumer-audit.yml',
  '.github/workflows/shadow-userscript-artifact.yml',
  '.github/workflows/plan07-r489-candidate-coverage-draft.yml'
];
for (const relativePath of exactHeadValidationWorkflows) {
  const workflow = fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8');
  const lines = workflow.split(/\r?\n/);
  const onIndex = lines.findIndex(line => /^on:\s*$/.test(line));
  assert.ok(onIndex >= 0, relativePath + ' must declare workflow triggers');
  const pullRequestIndex = lines.findIndex((line, index) =>
    index > onIndex && /^  pull_request:\s*$/.test(line));
  assert.ok(pullRequestIndex >= 0, relativePath + ' must validate pull requests');
  const nextEventIndex = lines.findIndex((line, index) =>
    index > pullRequestIndex && /^  [A-Za-z][A-Za-z0-9_-]*:\s*$/.test(line));
  const pullRequestBlock = lines.slice(pullRequestIndex + 1,
    nextEventIndex < 0 ? lines.length : nextEventIndex).join('\n');
  assert.doesNotMatch(pullRequestBlock, /^    branches:/m,
    relativePath + ' must validate a stacked child against its actual base, not force a main-target carrier PR');
}

const retiredActivePaths = [
  'research/capture/capture_observation_adapter_research247.js',
  'research/capture/capture_tick_reconciler_r430.js',
  'research/capture/capture_turn_cycle_observer_r439.js',
  'research/counterfactual/native_counterfactual_adapter_research236.js',
  'runtime/adapters/game_client_log_observation_research246.js',
  'runtime/adapters/game_client_observation_transport_research249.js',
  'runtime/adapters/live_combat_stat_observation_research246.js',
  'runtime/adapters/live_decision_observation_research248.js',
  'runtime/safety/production_runtime_controls_r459.js',
  'src/actions/aegis_recipient_sets_shared_r448.js',
  'src/actions/current_viewer_skill_descriptor_metadata_r422.js',
  'src/actions/current_viewer_target_provider_r423.js',
  'src/actions/native_availability_evidence_adapter_r385.js',
  'src/actions/native_availability_evidence_instrumentation_r386.js',
  'src/strategy/strategic_counterfactual_runner_research173.js',
  'src/strategy/strategic_observable_counterfactual_research267.js',
  'training/evaluation/strategic_decision_benchmark_research186.js',
  'training/pipeline/engine_selfplay_runner_research273.js',
  'training/pipeline/engine_stage1_candidate_wpr_research274.js',
  'training/wpr/engine_selfplay_wpr_population_r419.js',
  'src/actions/current_viewer_profile_input_r444.js',
  'src/actions/native_catalog_scheduled_bridge_r403.js',
  'src/actions/native_catalog_scheduled_bridge_r425.js',
  'src/actions/native_catalog_scheduled_bridge_shared_r447.js',
  'training/wpr/team5v5_value_feature_gate_research263.js'
];
for (const file of retiredActivePaths) {
  assert.equal(fs.existsSync(path.join(repositoryRoot, file)), false,
    file + ' is a superseded path and must not be restored');
}
const descriptiveModules = [
  'research/capture/capture_observation_adapter.js',
  'research/capture/capture_tick_reconciler.js',
  'research/capture/capture_turn_cycle_observer.js',
  'runtime/adapters/game_client_log_observation.js',
  'runtime/adapters/game_client_observation_transport.js',
  'runtime/adapters/live_combat_stat_observation.js',
  'runtime/adapters/live_decision_observation.js',
  'runtime/safety/production_runtime_controls.js',
  'src/actions/current_viewer_skill_descriptor_metadata.js',
  'src/actions/current_viewer_target_provider.js',
  'src/actions/native_availability_evidence_adapter.js',
  'src/actions/native_availability_evidence_instrumentation.js',
  'src/strategy/strategic_counterfactual_runner.js',
  'src/strategy/strategic_observable_counterfactual.js',
  'training/pipeline/engine_simulator_root_source.js'
];
for (const file of descriptiveModules) {
  assert.ok(fs.existsSync(path.join(repositoryRoot, file)), file + ' must use its responsibility-based path');
}
assert.ok(!agentInstructions.includes('issues/148'), 'agent instructions must not point at the retired dispatch ID');
// The live authorization boundary belongs to the locked product Plan, not to
// one volatile onboarding sentence in AGENTS.md. Verify the governing contract.
assert.ok(operatingPlan.includes('**Live action eligibility:** stale/mismatched/malformed/ambiguous state'));
assert.ok(operatingPlan.includes('Missing game-mechanic semantics are not a blanket stop'),
  'hypothesis-derived candidate generation and legality inference must remain part of live decision-making');
assert.ok(operatingPlan.includes('A hypothesis-derived own-action candidate may enter the live submission path'),
  'the policy may submit an inferred candidate when operational runtime safeguards pass');
assert.ok(operatingPlan.includes('actual required server permission flags'),
  'actual platform permissions remain an independent live-write safeguard');
assert.ok(operatingPlan.includes('Each world starts from the same current state but may derive its **own candidate set**'),
  'hypothesis worlds may generate different candidate sets');
assert.ok(agentInstructions.includes('**Hypothesis-driven candidates:**'));
assert.ok(agentInstructions.includes('**Operational authority remains separate:**'));
assert.ok(operatingPlan.includes('The strict fail-closed boundary remains mandatory for live writes'));
assert.ok(operatingPlan.includes('Hypotheses are a first-class live and offline decision capability'));
assert.ok(operatingPlan.includes('Hypothesis worlds may generate additional candidate actions and conditional legality/eligibility'),
  'the Plan must permit inferred candidates to influence live decisions without mislabelling their evidence status');
assert.ok(operatingPlan.includes('The sole owner decision is final model acceptance'));
assert.ok(!operatingPlan.includes('No unattended matchmaking'));
assert.ok(!operatingPlan.includes('After the user explicitly starts a match/run'));
assert.ok(operatingPlan.includes('no separate activation approval'));
assert.ok(operatingPlan.includes('may autonomously enter matchmaking and start new matches without per-match user intervention once unattended mode is enabled'));
assert.ok(operatingPlan.includes('Machine-enforced execution order (not owner checkpoints)'));
assert.ok(operatingPlan.includes('This baseline is frozen after the present owner-directed amendment'));

assert.ok(operatingPlan.includes('LOCKED EXECUTION BASELINE'));
assert.ok(!operatingPlan.includes('- [ ] ') && !operatingPlan.includes('- [x] '), 'the Plan must not embed live completion-status markers');
assert.ok(!operatingPlan.includes('**Effective:** on merge to protected `main`'));
assert.ok(operatingPlan.includes('## 10. Final acceptance requirements'));
assert.ok(operatingPlan.includes('Product priority and contribution size are different things'));
assert.ok(operatingPlan.includes('Any contributor may take an unowned major capability'));
assert.ok(!operatingPlan.includes('Before PR #255 is merged'));
assert.ok(!operatingPlan.includes('## 11. Initial execution focus'));
assert.ok(!operatingPlan.includes('Credentialed source capture remains a separate workflow'));
assert.ok(!operatingPlan.includes('work/STATUS.md is one short snapshot'));
assert.ok(operatingPlan.includes('[Issue #492]'));
assert.ok(!operatingPlan.includes('issues/148'), 'the active Plan must not point at the retired dispatch ID');
assert.equal(report.schema, 'veyra.repository_consumer_audit.v2');
assert.equal(report.scope.dynamicOrExternalConsumersMayExist, true);
assert.match(report.scope.dynamicConsumerAssessment, /dynamic imports/);
assert.equal(Object.values(report.repositoryRoleCounts).reduce((sum, count) => sum + count, 0),
  report.summary.trackedFileCount, 'the role map must cover every tracked file');
assert.equal(report.classifications.length, report.trackedFiles.length);
for (const item of report.classifications) {
  assert.equal(typeof item.repositoryRole, 'string', item.path + ' needs an explicit repository role');
  assert.equal(typeof item.responsibility, 'string', item.path + ' needs a responsibility statement');
  assert.equal(typeof item.authorityScope, 'string', item.path + ' needs an authority/evidence boundary');
  assert.ok(Array.isArray(item.bundleTargets), item.path + ' needs per-target build reachability');
  assert.ok(Array.isArray(item.directImportPaths), item.path + ' needs direct static imports');
  assert.ok(Array.isArray(item.externalImportSpecifiers), item.path + ' needs external import evidence');
  assert.ok(Array.isArray(item.consumerEvidence), item.path + ' needs consumer evidence records');
  assert.equal(item.staticConsumerCount, item.consumerEvidence.length,
    item.path + ' staticConsumerCount counts reference records, not distinct source files');
  assert.deepEqual(item.consumerPaths,
    [...new Set(item.consumerEvidence.map(reference => reference.from))].sort(),
    item.path + ' consumerPaths lists distinct consuming source files');
  assert.ok(['dynamic_or_external_use_not_excluded_by_static_scan', 'static_path_scan_only']
    .includes(item.dynamicConsumerAssessment));
}
const expectedRoles = [
  ['PLAN.md', 'product_plan', 'product_authority'],
  ['AGENTS.md', 'repository_operating_instructions', 'operating_authority'],
  ['data/skill_book.json', 'data_or_rule_input', 'maintained_data_input'],
  ['src/core/engine.js', 'canonical_engine_core', 'maintained_engine_source'],
  ['src/actions/current_viewer_native_legal_action_provider.js', 'maintained_action_domain', 'maintained_action_source'],
  ['runtime/adapters/game_client_state_adapter.js', 'runtime_adapter', 'runtime_integration'],
  ['research/capture/capture_observation_adapter.js', 'capture_research_adapter', 'research_only'],
  ['training/pipeline/engine_selfplay_runner.js', 'training_pipeline', 'training_only'],
  ['tests/offline-candidate-bridge-r550.cjs', 'test_or_regression_contract', 'test_only'],
  ['.github/workflows/engine-validation.yml', 'workflow_configuration', 'automation_configuration'],
  ['build/module-registry.json', 'module_registry', 'derived_build_manifest'],
  ['docs/ENGINE_AND_SOURCE_CONTRACT.md', 'product_or_architecture_documentation', 'documentation'],
  ['history/PLAN_07_PRE_RESET_2026-12-07.md', 'historical_archive', 'historical_only'],
  ['work/CURRENT_ENGINE.json', 'operational_state', 'operational_state']
];
for (const [filePath, role, authority] of expectedRoles) {
  const row = report.classifications.find(item => item.path === filePath);
  assert.ok(row, filePath + ' must be present in the current tracked inventory');
  assert.equal(row.repositoryRole, role, filePath + ' role');
  assert.equal(row.authorityScope, authority, filePath + ' authority scope');
}
assert.ok(Array.isArray(report.externalImportReferences));

const currentViewerActionProvider = report.classifications.find(item =>
  item.path === 'src/actions/current_viewer_native_legal_action_provider.js');
assert.deepEqual(currentViewerActionProvider.directImportPaths, [
  'runtime/adapters/game_client_state_adapter.js',
  'src/actions/current_viewer_action_envelope_provider.js',
  'src/actions/current_viewer_skill_descriptor_metadata.js',
  'src/actions/current_viewer_target_provider.js',
  'src/actions/native_action_catalog.js',
  'src/actions/native_availability_evidence_adapter.js'
]);
assert.ok(currentViewerActionProvider.consumerEvidence.some(row =>
  row.from === 'src/entry/headless_automator_entry.js' && row.kind === 'path_literal'),
  'the headless entrypoint has an explicit literal R553 provider reference');
assert.ok(currentViewerActionProvider.consumerEvidence.some(row =>
  row.from === 'src/entry/player_decision_kernel.js' && row.kind === 'path_literal'),
  'the browser decision entrypoint has an explicit literal R553 provider reference');

// pathlib joins are static consumers too: the audited formula-type fixture is
// assembled from quoted path segments in the Python regression test rather
// than one full-path literal.
const embeddedMemberFixturePath = [
  'tests', 'fixtures', 'raw_embedded_formula_member_types_v1.json'
].join('/');
const embeddedMemberPythonTestPath = [
  'tests', 'test_historical_pvp_raw_embedded_formula_paths.py'
].join('/');
const embeddedMemberFixture = report.classifications.find(item =>
  item.path === embeddedMemberFixturePath);
assert.equal(embeddedMemberFixture.classification, 'test_or_regression_consumer');
assert.ok(embeddedMemberFixture.consumerEvidence.some(row =>
  row.from === embeddedMemberPythonTestPath
  && ['path_literal', 'python_path_join'].includes(row.kind)),
  'the Python pathlib/literal reference must resolve to the consumed fixture');
assert.ok(embeddedMemberFixture.consumerPaths.includes(embeddedMemberPythonTestPath),
  'consumerPaths must expose the Python test as a distinct consuming source file');
assert.equal(report.candidateOrphans.some(item =>
  item.path === embeddedMemberFixturePath), false,
  'a statically consumed fixture must not be listed as a candidate orphan');
assert.deepEqual(currentViewerActionProvider.bundleTargets, ['decision', 'headless'],
  'current-viewer provider is reachable from both maintained product build targets');
assert.equal(currentViewerActionProvider.dynamicConsumerAssessment, 'dynamic_or_external_use_not_excluded_by_static_scan',
  'JavaScript provider source must not be classified as dynamically unused by a static scan');
const policyRuntime = report.classifications.find(item =>
  item.path === 'src/strategy/policy_runtime.js');
assert.deepEqual(policyRuntime.bundleTargets, ['decision', 'headless'],
  'the policy runtime is shared by the browser decision and headless builds');
assert.ok(policyRuntime.consumerEvidence.some(row =>
  row.from === 'src/entry/player_decision_kernel.js'),
  'the browser decision entrypoint consumes the policy runtime');
assert.ok(policyRuntime.consumerEvidence.some(row =>
  row.from === 'src/runtime/headless_policy_binding.js'),
  'the headless binding consumes the policy runtime');

const actionEnvelopeProvider = report.classifications.find(item =>
  item.path === 'src/actions/current_viewer_action_envelope_provider.js');
assert.deepEqual(actionEnvelopeProvider.bundleTargets, ['decision', 'headless'],
  'the canonical action-envelope provider is shared by browser and headless builds');
assert.ok(actionEnvelopeProvider.consumerEvidence.some(row =>
  row.from === 'src/actions/current_viewer_native_legal_action_provider.js'),
  'the current-viewer legal-action composition consumes the canonical action-envelope provider');

assert.equal(report.scope.repositoryRoot, '.');
assert.equal(report.scope.trackedFilesOnly, true);
assert.equal(report.summary.auditInventoryCount, report.trackedFiles.length);
assert.equal(report.summary.buildFileCount, report.trackedFiles.filter(file => file.startsWith('build/')).length);
assert.equal(report.summary.workflowFileCount, report.trackedFiles.filter(file => file.startsWith('.github/workflows/')).length);
assert.deepEqual(report.classifications.map(item => item.path), report.trackedFiles);
assert.ok(report.trackedFiles.includes('build/module-registry.json'));
assert.ok(report.trackedFiles.includes('package.json'));
assert.ok(report.classifications.some(item =>
  item.path.startsWith('.github/workflows/') && item.classification === 'workflow_entrypoint'
));
assert.ok(report.classifications.some(item =>
  item.path.startsWith('build/') && item.classification === 'build_manifest_or_configuration'
));
assert.ok(report.classifications.some(item =>
  item.path.startsWith('docs/') && item.classification === 'documentation'
));
for (const file of ['training/models/r455/README.md', 'ui/README.md']) {
  assert.equal(
    report.classifications.find(item => item.path === file)?.classification,
    'documentation',
    file + ' must be classified as documentation, not an orphan candidate'
  );
}
assert.ok(!report.trackedFiles.includes('work/STATUS.md'), 'there is one current dispatch source: #492');
assert.ok(!report.trackedFiles.includes('ui/package.json'), 'the .mjs UI needs no nested package metadata');
assert.ok(fs.existsSync(path.join(repositoryRoot, 'work/CURRENT_ENGINE.json')));
assert.ok(!report.trackedFiles.includes('ui/src/panel.css'), 'unused UI stylesheet must not return');
assert.equal(report.scope.versionSuffixesAreNotHistoricalProof, true);
assert.equal(report.scope.noFilesDeletedOrModified, true);

assert.deepEqual(Object.keys(report.targets).sort(), ['decision', 'headless', 'kernel']);
for (const [name, entry] of Object.entries(report.targets)) {
  assert.ok(report.targetReachability[name].includes(entry), name + ' entry is reachable');
}
assert.equal(report.registryMissing.length, 0);
assert.equal(report.registryUntracked.length, 0);
assert.deepEqual(report.registryIntegrityMismatches, [],
  'registered module byte/hash mismatches: ' + JSON.stringify(report.registryIntegrityMismatches));
assert.equal(report.unresolvedBuilderDependencies.length, 0);

assert.ok(report.summary.trackedFileCount > 0);
assert.ok(report.summary.registeredModuleCount > 0);
assert.ok(report.packageScriptNames.includes('test:smoke'));
assert.ok(report.packageScriptNames.includes('audit:structure:json'));
assert.ok(report.workflowFiles.some(file => file.startsWith('.github/workflows/')));
assert.ok(report.classifications.some(item => item.classification === 'included_in_modular_build'));
assert.ok(report.classifications.some(item =>
  item.classification === 'registered_not_in_current_build_roots'
  || item.classification === 'referenced_nonbuild_source_or_data'
));

const parsed = parseBuildTargets("const targets = { one: { entry: 'src/one.js' }, two: { entry: 'src/two.js' } };");
assert.deepEqual(parsed, { one: 'src/one.js', two: 'src/two.js' });
const tracked = new Set(['src/a.js', 'src/b.json']);
assert.deepEqual(resolveImport('src/a.js', './b.json', tracked), { path: 'src/b.json' });
assert.deepEqual(resolveImport('src/a.js', 'node:fs', tracked), { external: true });

assert.equal(escapeMarkdownTableCell('src/a|b.js'), 'src/a\\|b.js');
assert.equal(
  escapeMarkdownTableCell('src/a' + String.fromCharCode(10) + 'b.js'),
  'src/a b.js'
);

const markdown = renderMarkdown(report);
const pipePathMarkdown = renderMarkdown({
  ...report,
  classifications: [
    ...report.classifications,
    {
      path: 'tests/path|with-pipe.cjs',
      classification: 'test_or_regression_consumer',
      repositoryRole: 'test_or_regression_contract',
      authorityScope: 'test_only',
      bundleTargets: [],
      registryMember: false,
      reachableFromBuild: false,
      staticConsumerCount: 0
    }
  ]
});
assert.ok(pipePathMarkdown.includes('tests/path\\|with-pipe.cjs'));
assert.match(markdown, /Tracked-file inventory and static consumers/);
assert.match(markdown, /Authority scope/);
assert.match(markdown, /Build targets/);
assert.ok(markdown.includes('| package.json | package_configuration | build_configuration | repository_root_configuration_or_instruction |'));
assert.match(markdown, /Candidate review list \(not deletion recommendations\)/);
assert.match(markdown, /Versioned filenames and low inbound reference counts are not historical\/archive evidence/);

console.log(
  'Repository consumer audit passed: ' + report.summary.trackedFileCount + ' tracked files, '
  + report.summary.registeredModuleCount + ' registered modules, '
  + report.summary.builderDependencyEdgeCount + ' builder edges, '
  + report.candidateOrphans.length + ' conservative review candidates'
);
