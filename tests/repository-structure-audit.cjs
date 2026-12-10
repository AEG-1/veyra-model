'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { auditRepository, parseBuildTargets, resolveImport, renderMarkdown, escapeMarkdownTableCell } = require('../scripts/audit-repository-structure.js');

const report = auditRepository();

const repositoryRoot = path.resolve(__dirname, '..');
const agentInstructions = fs.readFileSync(path.join(repositoryRoot, 'AGENTS.md'), 'utf8');
const operatingPlan = fs.readFileSync(path.join(repositoryRoot, 'PLAN.md'), 'utf8');

assert.ok(agentInstructions.includes('`PLAN.md` is the sole authority'));
assert.ok(agentInstructions.includes('[Issue #492]') && agentInstructions.includes('single live dispatch queue'));
assert.ok(agentInstructions.includes('`work/STATUS.md` is a milestone snapshot, not another queue'));
assert.ok(agentInstructions.includes('Do not create a parallel dispatch queue'));
assert.ok(agentInstructions.includes('If #492 itself ever needs replacement, migrate its contents and links as one coordinated change'));
assert.ok(agentInstructions.includes('one canonical live queue'));
assert.ok(agentInstructions.includes('When an active work issue reaches 100 comments'));
assert.ok(agentInstructions.includes('Treat 100 comments as a review trigger, not an issue-creation quota'));
assert.ok(agentInstructions.includes('issues/new?template=work-package-continuation.md'));
assert.ok(fs.existsSync(path.join(repositoryRoot, '.github/ISSUE_TEMPLATE/work-package-continuation.md')));
assert.ok(agentInstructions.includes('Never close an issue whose ID/state is consumed by a workflow'));
assert.ok(agentInstructions.includes('NOT_DISPATCHED_TOOL_UNAVAILABLE'));
assert.ok(agentInstructions.includes('A skipped job is not a pass'));
assert.ok(!agentInstructions.includes('issues/148'), 'agent instructions must not point at the retired dispatch ID');
assert.ok(operatingPlan.includes('LOCKED EXECUTION BASELINE'));
assert.ok(operatingPlan.includes('[Issue #492]') && operatingPlan.includes('#492 is the single dispatch point'));
assert.ok(!operatingPlan.includes('issues/148'), 'the active Plan must not point at the retired dispatch ID');
assert.ok(!agentInstructions.includes('issues/148'), 'agent instructions must not point at the retired dispatch ID');

assert.equal(report.schema, 'veyra.repository_consumer_audit.v2');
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
      registryMember: false,
      reachableFromBuild: false,
      staticConsumerCount: 0
    }
  ]
});
assert.ok(pipePathMarkdown.includes('tests/path\\|with-pipe.cjs'));
assert.match(markdown, /Tracked-file inventory and static consumers/);
assert.ok(markdown.includes('| package.json | repository_root_configuration_or_instruction |'));
assert.match(markdown, /Candidate review list \(not deletion recommendations\)/);
assert.match(markdown, /Versioned filenames and low inbound reference counts are not historical\/archive evidence/);

console.log(
  'Repository consumer audit passed: ' + report.summary.trackedFileCount + ' tracked files, '
  + report.summary.registeredModuleCount + ' registered modules, '
  + report.summary.builderDependencyEdgeCount + ' builder edges, '
  + report.candidateOrphans.length + ' conservative review candidates'
);
