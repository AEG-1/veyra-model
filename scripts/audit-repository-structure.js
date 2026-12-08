'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const TEXT_EXTENSIONS = new Set([
  '.js', '.cjs', '.mjs', '.json', '.md', '.yml', '.yaml', '.py', '.css',
  '.html', '.htm', '.txt', '.sh'
]);
const INTERNAL_PREFIXES = [
  'src/', 'runtime/', 'research/', 'training/', 'data/', 'scripts/',
  'tests/', 'build/', 'qualification/', 'history/', 'docs/', 'ui/'
];
const SOURCE_PREFIXES = [
  'src/', 'runtime/', 'research/', 'training/', 'data/', 'scripts/',
  'tests/', 'ui/', 'qualification/'
];
const NODE_BUILTINS = new Set([
  'assert', 'buffer', 'child_process', 'crypto', 'events', 'fs', 'http',
  'https', 'module', 'os', 'path', 'process', 'readline', 'stream',
  'url', 'util', 'vm', 'zlib'
]);

function normalizeRepoPath(value) {
  const normalized = path.posix.normalize(value.replace(/\\/g, '/'));
  return normalized.replace(/^\.\//, '');
}

function listTrackedFiles(root) {
  const output = execFileSync('git', ['ls-files', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  });
  return output.split('\0').filter(Boolean).map(normalizeRepoPath).sort();
}

function readJson(root, relativePath) {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
}

function isTextFile(relativePath) {
  return TEXT_EXTENSIONS.has(path.extname(relativePath).toLowerCase())
    || ['LICENSE', 'NOTICE', 'AGENTS.md'].includes(path.basename(relativePath));
}

function resolveImport(fromPath, specifier, trackedSet) {
  let candidate;
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    candidate = normalizeRepoPath(path.posix.join(path.posix.dirname(fromPath), specifier));
  } else if (INTERNAL_PREFIXES.some(prefix => specifier.startsWith(prefix))) {
    candidate = normalizeRepoPath(specifier);
  } else {
    return { external: true };
  }

  const withoutQuery = candidate.split(/[?#]/, 1)[0];
  const candidates = [
    withoutQuery,
    withoutQuery + '.js',
    withoutQuery + '.mjs',
    withoutQuery + '.cjs',
    withoutQuery + '.json',
    path.posix.join(withoutQuery, 'index.js')
  ];
  const resolved = candidates.find(item => trackedSet.has(item));
  if (resolved) return { path: resolved };
  return { missing: withoutQuery };
}

function extractImportSpecifiers(content) {
  const results = [];
  const patterns = [
    { kind: 'builder_require', regex: /__require\s*\(\s*['"]([^'"]+)['"]\s*\)/g },
    { kind: 'commonjs_require', regex: /(?<![_\w])require\s*\(\s*['"]([^'"]+)['"]\s*\)/g },
    { kind: 'native_require', regex: /(?:__nativeRequire|nativeRequire)\s*\(\s*['"]([^'"]+)['"]\s*\)/g },
    { kind: 'esm_from', regex: /\bfrom\s*['"]([^'"]+)['"]/g },
    { kind: 'esm_side_effect', regex: /\bimport\s*['"]([^'"]+)['"]/g }
  ];
  for (const pattern of patterns) {
    for (const match of content.matchAll(pattern.regex)) {
      results.push({ kind: pattern.kind, specifier: match[1], index: match.index });
    }
  }
  return results;
}

function extractPathReferences(content, fromPath, trackedSet) {
  const references = [];
  const candidatePattern = /(?:^|[\s"'(])((?:\.\.?\/)?(?:src|runtime|research|training|data|scripts|tests|build|qualification|history|docs|ui)\/[A-Za-z0-9_./@+-]+)(?=$|[\s"'),;:])/gm;
  for (const match of content.matchAll(candidatePattern)) {
    const raw = match[1].replace(/[),;:]+$/, '');
    let candidate = raw;
    if (raw.startsWith('./') || raw.startsWith('../')) {
      candidate = normalizeRepoPath(path.posix.join(path.posix.dirname(fromPath), raw));
    } else {
      candidate = normalizeRepoPath(raw);
    }
    if (trackedSet.has(candidate)) {
      references.push({ from: fromPath, to: candidate, kind: 'path_literal' });
      continue;
    }
    const withCommonExtension = ['.js', '.cjs', '.mjs', '.json', '.md', '.yml', '.yaml']
      .map(extension => candidate + extension)
      .find(item => trackedSet.has(item));
    if (withCommonExtension) {
      references.push({ from: fromPath, to: withCommonExtension, kind: 'path_literal' });
    }
  }
  return references;
}

function parseBuildTargets(builderSource) {
  const targets = {};
  const expression = /([A-Za-z][A-Za-z0-9_-]*)\s*:\s*\{\s*entry:\s*['"]([^'"]+)['"]/g;
  for (const match of builderSource.matchAll(expression)) {
    targets[match[1]] = match[2];
  }
  return targets;
}

function buildDependencyGraph(root, registry, trackedSet) {
  const modules = new Map(registry.modules.map(row => [row.id, row]));
  const edges = [];
  const unresolved = [];
  const registryMissing = [];
  const registryUntracked = [];
  const integrityMismatches = [];

  for (const row of registry.modules) {
    const absolutePath = path.join(root, row.id);
    if (!trackedSet.has(row.id)) registryUntracked.push(row.id);
    if (!fs.existsSync(absolutePath)) {
      registryMissing.push(row.id);
      continue;
    }
    const bytes = fs.readFileSync(absolutePath);
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    if (bytes.length !== row.bytes || digest !== row.sha256) {
      integrityMismatches.push({
        path: row.id,
        expectedBytes: row.bytes,
        actualBytes: bytes.length,
        expectedSha256: row.sha256,
        actualSha256: digest
      });
    }
    if (row.type === 'json') continue;
    const source = bytes.toString('utf8');
    for (const item of extractImportSpecifiers(source)) {
      if (item.kind !== 'builder_require') continue;
      const resolved = resolveImport(row.id, item.specifier, trackedSet);
      if (resolved.path) {
        edges.push({ from: row.id, to: resolved.path, kind: 'builder_require' });
        if (!modules.has(resolved.path)) {
          unresolved.push({ from: row.id, specifier: item.specifier, reason: 'not_in_registry' });
        }
      } else if (resolved.missing) {
        unresolved.push({ from: row.id, specifier: item.specifier, reason: 'missing_file', candidate: resolved.missing });
      }
    }
  }

  return { modules, edges, unresolved, registryMissing, registryUntracked, integrityMismatches };
}

function computeReachability(entry, adjacency) {
  const visited = new Set();
  const queue = [entry];
  while (queue.length) {
    const current = queue.pop();
    if (visited.has(current)) continue;
    visited.add(current);
    for (const dependency of adjacency.get(current) || []) {
      if (!visited.has(dependency)) queue.push(dependency);
    }
  }
  return [...visited].sort();
}

function extractOperationalReferences(root, trackedFiles, trackedSet) {
  const references = [];
  const packagePath = 'package.json';
  const packageJson = fs.existsSync(path.join(root, packagePath))
    ? readJson(root, packagePath) : { scripts: {} };
  for (const [scriptName, command] of Object.entries(packageJson.scripts || {})) {
    for (const reference of extractPathReferences(command, packagePath, trackedSet)) {
      references.push({ ...reference, kind: 'package_script', consumer: scriptName });
    }
  }

  for (const file of trackedFiles) {
    if (!file.startsWith('.github/workflows/') || !isTextFile(file)) continue;
    const content = fs.readFileSync(path.join(root, file), 'utf8');
    for (const reference of extractPathReferences(content, file, trackedSet)) {
      references.push({ ...reference, kind: 'workflow', consumer: file });
    }
  }
  return { packageJson, references };
}

function auditRepository(root = ROOT) {
  const trackedFiles = listTrackedFiles(root);
  const trackedSet = new Set(trackedFiles);
  const registry = readJson(root, 'build/module-registry.json');
  const builderSource = fs.readFileSync(path.join(root, 'scripts/build-headless-runtime.js'), 'utf8');
  const targets = parseBuildTargets(builderSource);
  const graph = buildDependencyGraph(root, registry, trackedSet);
  const adjacency = new Map();
  const inbound = new Map();

  for (const edge of graph.edges) {
    if (!adjacency.has(edge.from)) adjacency.set(edge.from, new Set());
    adjacency.get(edge.from).add(edge.to);
    inbound.set(edge.to, (inbound.get(edge.to) || 0) + 1);
  }

  const targetReachability = {};
  for (const [name, entry] of Object.entries(targets)) {
    targetReachability[name] = computeReachability(entry, adjacency);
  }
  const reachableByAnyBuild = new Set(Object.values(targetReachability).flat());
  const operational = extractOperationalReferences(root, trackedFiles, trackedSet);
  const allPathReferences = [];
  const importEdges = [];
  const externalImports = {};
  const unresolvedImports = [];

  for (const file of trackedFiles) {
    if (!isTextFile(file)) continue;
    const absolutePath = path.join(root, file);
    const content = fs.readFileSync(absolutePath, 'utf8');
    allPathReferences.push(...extractPathReferences(content, file, trackedSet));

    if (!/\.(?:js|cjs|mjs)$/.test(file)) continue;
    for (const item of extractImportSpecifiers(content)) {
      if (item.kind === 'builder_require') continue;
      const resolved = resolveImport(file, item.specifier, trackedSet);
      if (resolved.path) {
        importEdges.push({ from: file, to: resolved.path, kind: item.kind });
      } else if (resolved.missing) {
        unresolvedImports.push({
          from: file,
          specifier: item.specifier,
          kind: item.kind,
          candidate: resolved.missing
        });
      } else {
        const packageName = item.specifier.replace(/^node:/, '').split('/')[0];
        if (item.specifier.startsWith('node:') || NODE_BUILTINS.has(packageName)) continue;
        externalImports[packageName] = (externalImports[packageName] || 0) + 1;
      }
    }
  }

  const combinedReferences = [...allPathReferences, ...importEdges, ...operational.references];
  const consumersByPath = new Map();
  for (const reference of combinedReferences) {
    if (!consumersByPath.has(reference.to)) consumersByPath.set(reference.to, []);
    consumersByPath.get(reference.to).push(reference);
  }

  const registrySet = new Set(registry.modules.map(row => row.id));
  const sourceInventory = trackedFiles.filter(file =>
    SOURCE_PREFIXES.some(prefix => file.startsWith(prefix))
  );
  const classifications = trackedFiles.map(file => {
    const consumers = consumersByPath.get(file) || [];
    const isRegistry = registrySet.has(file);
    const isReachable = reachableByAnyBuild.has(file);
    let classification;
    if (/^(?:history|archive)\//.test(file) || /\/(?:archive|historical)\//.test(file)) {
      classification = 'explicit_historical_archive';
    } else if (file.startsWith('qualification/receipts/')) {
      classification = 'historical_or_diagnostic_receipt';
    } else if (file.startsWith('.github/workflows/')) {
      classification = 'workflow_entrypoint';
    } else if (file.startsWith('.github/')) {
      classification = 'repository_automation_configuration';
    } else if (file.startsWith('build/')) {
      classification = 'build_manifest_or_configuration';
    } else if (file.startsWith('docs/') || /(?:^|\/)README\.md$/i.test(file)) {
      classification = 'documentation';
    } else if (file.endsWith('/package.json')) {
      classification = 'package_configuration';
    } else if (file.startsWith('work/')) {
      classification = 'operational_status_snapshot';
    } else if (isReachable) {
      classification = 'included_in_modular_build';
    } else if (isRegistry) {
      classification = 'registered_not_in_current_build_roots';
    } else if (file.startsWith('tests/')) {
      classification = consumers.length ? 'test_or_regression_consumer' : 'test_not_found_in_static_consumers';
    } else if (file.startsWith('scripts/')) {
      classification = consumers.length ? 'operational_script_referenced' : 'script_without_static_consumer';
    } else if (consumers.length) {
      classification = 'referenced_nonbuild_source_or_data';
    } else if (SOURCE_PREFIXES.some(prefix => file.startsWith(prefix))) {
      classification = 'candidate_orphan_review_required';
    } else if (!file.includes('/')) {
      classification = 'repository_root_configuration_or_instruction';
    } else {
      classification = 'tracked_support_file_review_required';
    }
    return {
      path: file,
      classification,
      registryMember: isRegistry,
      reachableFromBuild: isReachable,
      builderInboundCount: inbound.get(file) || 0,
      staticConsumerCount: consumers.length,
      consumerPaths: [...new Set(consumers.map(item => item.from))].sort()
    };
  });

  const packageScriptNames = Object.keys(operational.packageJson.scripts || {}).sort();
  const workflowFiles = trackedFiles.filter(file => file.startsWith('.github/workflows/'));
  const buildFiles = trackedFiles.filter(file => file.startsWith('build/'));
  const sourceHashes = new Map();
  for (const file of sourceInventory) {
    const digest = crypto.createHash('sha256')
      .update(fs.readFileSync(path.join(root, file))).digest('hex');
    if (!sourceHashes.has(digest)) sourceHashes.set(digest, []);
    sourceHashes.get(digest).push(file);
  }
  const exactDuplicateContent = [...sourceHashes.entries()]
    .filter(([, paths]) => paths.length > 1)
    .map(([sha256, paths]) => ({ sha256, paths: paths.sort() }));

  const basenameMap = new Map();
  for (const file of sourceInventory) {
    const basename = path.posix.basename(file);
    if (!basenameMap.has(basename)) basenameMap.set(basename, []);
    basenameMap.get(basename).push(file);
  }
  const basenameCollisions = [...basenameMap.entries()]
    .filter(([, paths]) => paths.length > 1)
    .map(([basename, paths]) => ({ basename, paths: paths.sort() }));

  const summary = {
    trackedFileCount: trackedFiles.length,
    auditInventoryCount: trackedFiles.length,
    sourceInventoryCount: sourceInventory.length,
    buildFileCount: buildFiles.length,
    registeredModuleCount: registry.modules.length,
    registryMissingCount: graph.registryMissing.length,
    registryUntrackedCount: graph.registryUntracked.length,
    registryIntegrityMismatchCount: graph.integrityMismatches.length,
    builderDependencyEdgeCount: graph.edges.length,
    sourceImportEdgeCount: importEdges.length,
    staticPathReferenceCount: allPathReferences.length,
    workflowFileCount: workflowFiles.length,
    packageScriptCount: packageScriptNames.length,
    candidateOrphanCount: classifications.filter(item =>
      item.classification === 'candidate_orphan_review_required'
      || item.classification === 'script_without_static_consumer'
      || item.classification === 'test_not_found_in_static_consumers'
    ).length
  };

  return {
    schema: 'veyra.repository_consumer_audit.v2',
    scope: {
      repositoryRoot: '.',
      trackedFilesOnly: true,
      auditCoverage: 'every tracked repository path is listed and classified',
      builderDependencyRule: 'static __require only, matching scripts/build-headless-runtime.js',
      versionSuffixesAreNotHistoricalProof: true,
      noFilesDeletedOrModified: true
    },
    trackedFiles,
    targets,
    targetReachability,
    summary,
    packageScriptNames,
    workflowFiles,
    classifications,
    candidateOrphans: classifications.filter(item =>
      item.classification === 'candidate_orphan_review_required'
      || item.classification === 'script_without_static_consumer'
      || item.classification === 'test_not_found_in_static_consumers'
    ),
    registryMissing: graph.registryMissing,
    registryUntracked: graph.registryUntracked,
    registryIntegrityMismatches: graph.integrityMismatches,
    unresolvedBuilderDependencies: graph.unresolved,
    unresolvedStaticImports: unresolvedImports,
    externalImportCounts: externalImports,
    builderEdges: graph.edges,
    sourceImportEdges: importEdges,
    exactDuplicateContent,
    basenameCollisions
  };
}

function escapeMarkdownTableCell(value) {
  return String(value).replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
}

function renderMarkdown(report) {
  const lines = [
    '# VEYRA repository consumer audit',
    '',
    'This is a static inventory, not a deletion plan. Reachability is computed from the three builder entries using the same static __require dependency convention as the modular builder. Non-build consumers are separately recorded from package scripts, workflows, imports and path references.',
    '',
    '## Summary',
    '',
    '| Measure | Count |',
    '|---|---:|',
    ...Object.entries(report.summary).map(([key, value]) => '| ' + key + ' | ' + value + ' |'),
    '',
    '## Build target reachability',
    '',
    '| Target | Entry | Reachable modules |',
    '|---|---|---:|',
    ...Object.entries(report.targets).map(([target, entry]) =>
      '| ' + target + ' | ' + entry + ' | ' + report.targetReachability[target].length + ' |'
    ),
    '',
    '## Tracked-file inventory and static consumers',
    '',
    '| Path | Classification | Registry member | Build reachable | Static consumers |',
    '|---|---|---:|---:|---:|',
    ...report.classifications.map(item =>
      '| ' + escapeMarkdownTableCell(item.path) + ' | ' + item.classification + ' | '
        + (item.registryMember ? 'yes' : 'no') + ' | '
        + (item.reachableFromBuild ? 'yes' : 'no') + ' | ' + item.staticConsumerCount + ' |'
    ),
    '',
    '## Classification counts',
    '',
    '| Classification | Count |',
    '|---|---:|',
    ...[...new Set(report.classifications.map(item => item.classification))].sort()
      .map(name => '| ' + name + ' | ' + report.classifications.filter(item => item.classification === name).length + ' |'),
    '',
    '## Candidate review list (not deletion recommendations)',
    '',
    ...(report.candidateOrphans.length
      ? report.candidateOrphans.map(item => '- ' + item.path + ' — ' + item.classification
          + '; ' + item.staticConsumerCount + ' detected static consumers')
      : ['- None detected by the conservative static rules.']),
    '',
    '## Integrity and graph exceptions',
    '',
    '- Missing registry files: ' + report.registryMissing.length,
    '- Registered files not tracked by Git: ' + report.registryUntracked.length,
    '- Registered byte/hash mismatches: ' + report.registryIntegrityMismatches.length,
    '- Unresolved builder dependencies: ' + report.unresolvedBuilderDependencies.length,
    '- Unresolved static imports: ' + report.unresolvedStaticImports.length,
    '- Exact duplicate source contents: ' + report.exactDuplicateContent.length,
    '',
    '## Interpretation limits',
    '',
    '- Workflow definitions and build manifests are classified as entrypoint/configuration files; their detected references are listed separately from module reachability.',
    '- Static scans do not prove absence of dynamic imports, runtime reflection, externally invoked commands or undocumented operational use.',
    '- A registered module outside all three current build roots can still be a deliberate test/training/research entry; it is classified separately and is not called orphaned.',
    '- Versioned filenames and low inbound reference counts are not historical/archive evidence.',
    '- Generated dist/ output is ignored by Git and is not treated as tracked source.',
    '- No files are deleted, renamed or consolidated by this audit.'
  ];
  return lines.join('\n') + '\n';
}

if (require.main === module) {
  const report = auditRepository();
  if (process.argv.includes('--json')) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else {
    process.stdout.write(renderMarkdown(report));
  }
}

module.exports = { auditRepository, renderMarkdown, parseBuildTargets, resolveImport, escapeMarkdownTableCell };
