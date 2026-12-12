'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { auditRepository, parseBuildTargets, resolveImport, renderMarkdown, escapeMarkdownTableCell } = require('../scripts/audit-repository-structure.js');

const report = auditRepository();

const repositoryRoot = path.resolve(__dirname, '..');
const agentInstructions = fs.readFileSync(path.join(repositoryRoot, 'AGENTS.md'), 'utf8');
const operatingPlan = fs.readFileSync(path.join(repositoryRoot, 'PLAN.md'), 'utf8');

// Keep the CI workflow inventory synchronized with the tracked workflow tree.
// New workflows must document their trigger, permission and artifact boundary.
const workflowDirectory = path.join(repositoryRoot, '.github', 'workflows');
const workflowFiles = fs.readdirSync(workflowDirectory)
  .filter(fileName => fileName.endsWith('.yml'))
  .sort();
const ciDocumentation = fs.readFileSync(path.join(repositoryRoot, 'docs', 'CI_AND_TESTS.md'), 'utf8');
const documentedWorkflowFiles = ciDocumentation.split(/\r?\n/)
  .filter(line => line.startsWith('| `') && line.includes('.yml` |'))
  .map(line => line.slice(3, line.indexOf('` |', 3)))
  .sort();
assert.deepEqual(documentedWorkflowFiles, workflowFiles,
  'docs/CI_AND_TESTS.md must inventory every tracked workflow exactly once');
assert.ok(ciDocumentation.includes(
  `The current tracked \`.github/workflows/\` inventory contains ${workflowFiles.length} workflows.`
), 'the documented workflow count must match the tracked workflow tree');

assert.ok(agentInstructions.includes('This is the contributor operating contract'));
assert.ok(agentInstructions.includes('Read the **body only** of [issue #492]'));
assert.ok(agentInstructions.includes('live coordination index'));
assert.ok(agentInstructions.includes('Choose an actionable slice in #492'));
assert.ok(agentInstructions.includes('work/STATUS.md') && agentInstructions.includes('not a status source'));
assert.ok(agentInstructions.includes('Work in parallel on independent deliverables'));
assert.ok(agentInstructions.includes('A small uncertainty or dependency may block only the exact action that needs it'));
assert.ok(agentInstructions.includes('Do not repeatedly investigate, restate or debate a minor blocker'));
assert.ok(agentInstructions.includes('Tech Lead is a hands-on engineering role'));
assert.ok(agentInstructions.includes('coordinates **and implements throughout**'));
assert.ok(agentInstructions.includes('Do not become a dispatcher or status monitor'));
assert.ok(agentInstructions.includes('Owner input is reserved for decisions the Plan explicitly assigns to the owner'));
assert.ok(agentInstructions.includes('Avoid activity without product progress'));
assert.ok(agentInstructions.includes('A skipped check is not a pass'));
assert.ok(agentInstructions.includes('Use maintained generators for registries, checksums and bundles'));
assert.ok(agentInstructions.includes('Preserve absent, null, empty, zero, false, malformed and stale as distinct observed states'));
assert.ok(agentInstructions.includes('run each alternative in a separate offline cloned world'));
assert.ok(agentInstructions.includes('Report invariant findings and what changes across worlds'));
assert.ok(agentInstructions.includes('hypothesis-only result is not proof of game rules'));
assert.ok(!agentInstructions.includes('issues/148'), 'agent instructions must not point at the retired dispatch ID');
// The live authorization boundary belongs to the locked product Plan, not to
// one volatile onboarding sentence in AGENTS.md. Verify the governing contract.
assert.ok(operatingPlan.includes('**Fail closed:** stale/mismatched/malformed/ambiguous state'));
assert.ok(operatingPlan.includes('unknown legality, actor mismatch or missing permission means do not submit'));
assert.ok(operatingPlan.includes('The strict fail-closed boundary remains mandatory for live actions and irreversible/security-sensitive operations'));
assert.ok(operatingPlan.includes('production activation and any controlled live test remain disabled until the exact release candidate meets the release criteria in §10 and the owner authorizes that release'));
assert.ok(!agentInstructions.includes('issues/148'), 'agent instructions must not point at the retired dispatch ID');
assert.ok(operatingPlan.includes('LOCKED EXECUTION BASELINE'));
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
  ['runtime/adapters/game_client_state_adapter_research244.js', 'runtime_adapter', 'runtime_integration'],
  ['research/capture/capture_observation_adapter_research247.js', 'capture_research_adapter', 'research_only'],
  ['training/pipeline/engine_selfplay_runner_research273.js', 'training_pipeline', 'training_only'],
  ['tests/offline-candidate-bridge-r550.cjs', 'test_or_regression_contract', 'test_only'],
  ['.github/workflows/engine-validation.yml', 'workflow_configuration', 'automation_configuration'],
  ['build/module-registry.json', 'module_registry', 'derived_build_manifest'],
  ['build/validation/R508_FINAL_FAST_REPLAY.json', 'validation_receipt', 'evidence_receipt'],
  ['docs/ENGINE_AND_SOURCE_CONTRACT.md', 'product_or_architecture_documentation', 'documentation'],
  ['history/PLAN_07_PRE_RESET_2026-12-07.md', 'historical_archive', 'historical_only'],
  ['work/STATUS.md', 'operational_state', 'operational_state'],
  ['ui/package.json', 'package_configuration', 'build_configuration']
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
  'runtime/adapters/game_client_state_adapter_research244.js',
  'src/actions/current_viewer_action_envelope_provider.js',
  'src/actions/current_viewer_skill_descriptor_metadata_r422.js',
  'src/actions/current_viewer_target_provider_r423.js',
  'src/actions/native_action_catalog.js',
  'src/actions/native_availability_evidence_adapter_r385.js'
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
assert.equal(
  report.classifications.find(item => item.path === 'ui/package.json')?.classification,
  'package_configuration'
);
assert.ok(!report.trackedFiles.includes('ui/src/panel.css'), 'unused UI stylesheet must not return');
assert.equal(report.scope.versionSuffixesAreNotHistoricalProof, true);
assert.equal(report.scope.noFilesDeletedOrModified, true);

assert.deepEqual(Object.keys(report.targets).sort(), ['decision', 'headless', 'kernel']);
for (const [name, entry] of Object.entries(report.targets)) {
  assert.ok(report.targetReachability[name].includes(entry), name + ' entry is reachable');
}
assert.equal(report.registryMissing.length, 0);
assert.equal(report.registryUntracked.length, 0);
assert.equal(report.registryIntegrityMismatches.length, 0);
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
