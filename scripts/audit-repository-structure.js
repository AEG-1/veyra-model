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

  // Python's pathlib commonly constructs repository paths as
  // ROOT / "tests" / "fixtures" / "name.json". The individual string
  // segments are static even though no single literal contains the full path.
  // Recognize that narrow source form so active fixtures are not reported as
  // consumer-free solely because the path is expressed as a pathlib join.
  if (fromPath.endsWith('.py')) {
    const pythonRootSegments = 'src|runtime|research|training|data|scripts|tests|build|qualification|history|docs|ui';
    const pythonPathJoinPattern = new RegExp(
      "(['\"])(" + pythonRootSegments + ")\\1((?:\\s*\\/\\s*(['\"])[A-Za-z0-9_.@+-]+\\4)+)",
      'g'
    );
    for (const match of content.matchAll(pythonPathJoinPattern)) {
      const joinedSegments = [
        match[2],
        ...Array.from(match[0].matchAll(/\/\s*(['"])([^'"]+)\1/g), part => part[2])
      ];
      const candidate = normalizeRepoPath(joinedSegments.join('/'));
      if (trackedSet.has(candidate)) {
        references.push({ from: fromPath, to: candidate, kind: 'python_path_join' });
      } else {
        const withCommonExtension = ['.js', '.cjs', '.mjs', '.json', '.md', '.yml', '.yaml']
          .map(extension => candidate + extension)
          .find(item => trackedSet.has(item));
        if (withCommonExtension) {
          references.push({ from: fromPath, to: withCommonExtension, kind: 'python_path_join' });
        }
      }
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


function classifyRepositoryRole(file) {
  const name = path.posix.basename(file);
  if (file === 'PLAN.md') return {
    repositoryRole: 'product_plan',
    responsibility: 'Locked product objective, stage gates and final acceptance authority.',
    authorityScope: 'product_authority'
  };
  if (file === 'AGENTS.md') return {
    repositoryRole: 'repository_operating_instructions',
    responsibility: 'Contributor operating contract and recovery/coordination rules.',
    authorityScope: 'operating_authority'
  };
  if (['README.md', 'CONTRIBUTING.md', 'SECURITY.md'].includes(name) && !file.includes('/')) return {
    repositoryRole: 'repository_guide',
    responsibility: 'Repository entry, contribution or security guidance.',
    authorityScope: 'documentation'
  };
  if (file === 'package.json' || file === 'package-lock.json'
      || file.endsWith('/package.json') || file.endsWith('/package-lock.json')) return {
    repositoryRole: 'package_configuration',
    responsibility: 'Pinned Node package scripts, dependencies or module-type interpretation.',
    authorityScope: 'build_configuration'
  };
  if (file.startsWith('.github/workflows/')) return {
    repositoryRole: 'workflow_configuration',
    responsibility: 'CI, evidence workflow or controlled operational workflow entrypoint.',
    authorityScope: 'automation_configuration'
  };
  if (file.startsWith('.github/')) return {
    repositoryRole: 'repository_automation_configuration',
    responsibility: 'Issue/PR templates and repository automation configuration.',
    authorityScope: 'automation_configuration'
  };
  if (file === 'build/module-registry.json') return {
    repositoryRole: 'module_registry',
    responsibility: 'Generated-source build registry of maintained module IDs, types, byte counts and content digests.',
    authorityScope: 'derived_build_manifest'
  };
  if (file.startsWith('build/validation/')) return {
    repositoryRole: 'validation_receipt',
    responsibility: 'Recorded build/test validation output; evidence, not executable runtime source.',
    authorityScope: 'evidence_receipt'
  };
  if (file.startsWith('build/') && /(?:SHA256SUMS|MANIFEST|RECEIPT)/i.test(name)) return {
    repositoryRole: 'derived_build_manifest_or_checksum',
    responsibility: 'Generated build/source/evidence manifest or checksum inventory.',
    authorityScope: 'derived_build_manifest'
  };
  if (file.startsWith('build/')) return {
    repositoryRole: 'build_configuration_or_guide',
    responsibility: 'Build-system documentation or configuration.',
    authorityScope: 'build_configuration'
  };
  if (file.startsWith('history/')) return {
    repositoryRole: 'historical_archive',
    responsibility: 'Superseded plans or prior engine-state records retained for provenance.',
    authorityScope: 'historical_only'
  };
  if (file.startsWith('qualification/receipts/')) return {
    repositoryRole: 'qualification_evidence_receipt',
    responsibility: 'Qualification/diagnostic evidence receipt; not a permission to promote or release.',
    authorityScope: 'evidence_receipt'
  };
  if (file.startsWith('qualification/')) return {
    repositoryRole: 'qualification_guard_or_guide',
    responsibility: 'Production-release gate configuration and qualification operating guidance.',
    authorityScope: 'qualification_control'
  };
  if (file.startsWith('docs/evidence/')) return {
    repositoryRole: 'evidence_documentation',
    responsibility: 'Source-linked evidence, capture or mechanics crosswalk documentation.',
    authorityScope: 'documentation_evidence'
  };
  if (file.startsWith('docs/')) return {
    repositoryRole: 'product_or_architecture_documentation',
    responsibility: 'Product plan support, Engine contracts, mechanics analysis and architecture documentation.',
    authorityScope: 'documentation'
  };
  if (file.startsWith('work/')) return {
    repositoryRole: 'operational_state',
    responsibility: 'Current Engine manifest or dated milestone/status snapshot; not another plan or dispatch queue.',
    authorityScope: 'operational_state'
  };
  if (file.startsWith('data/')) return {
    repositoryRole: 'data_or_rule_input',
    responsibility: 'Canonical skill/rule data, resource readiness inputs or pinned simulator seed manifests.',
    authorityScope: 'maintained_data_input'
  };
  if (file.startsWith('tests/fixtures/')) return {
    repositoryRole: 'test_fixture',
    responsibility: 'Deterministic input/expected-output fixture consumed by tests.',
    authorityScope: 'test_only'
  };
  if (file.startsWith('tests/phase1/')) return {
    repositoryRole: 'test_fixture_or_capture_contract',
    responsibility: 'Phase 1 browser/capture behavior contract or test fixture.',
    authorityScope: 'test_only'
  };
  if (file.startsWith('tests/')) return {
    repositoryRole: 'test_or_regression_contract',
    responsibility: 'Regression, integration, provenance, privacy or model/training contract test.',
    authorityScope: 'test_only'
  };
  if (file.startsWith('src/core/')) return {
    repositoryRole: 'canonical_engine_core',
    responsibility: 'Maintained combat state, mechanics, scheduler and transition implementation.',
    authorityScope: 'maintained_engine_source'
  };
  if (file.startsWith('src/actions/')) return {
    repositoryRole: 'maintained_action_domain',
    responsibility: 'Native action catalog, current-viewer candidate providers, target and action-envelope adapters.',
    authorityScope: 'maintained_action_source'
  };
  if (file.startsWith('src/entry/')) return {
    repositoryRole: 'runtime_entrypoint',
    responsibility: 'Headless/browser decision entrypoints composing maintained Engine modules.',
    authorityScope: 'runtime_entrypoint'
  };
  if (file.startsWith('src/runtime/')) return {
    repositoryRole: 'runtime_binding',
    responsibility: 'Runtime policy-binding and dependency composition for the maintained Engine.',
    authorityScope: 'runtime_entrypoint'
  };
  if (file.startsWith('src/strategy/')) return {
    repositoryRole: 'strategy_and_counterfactual',
    responsibility: 'Decision policy, actor-observable projection and counterfactual simulation contracts.',
    authorityScope: 'maintained_engine_source'
  };
  if (file.startsWith('src/userscript/')) return {
    repositoryRole: 'browser_product_adapter',
    responsibility: 'Browser userscript installation/host lifecycle adapter.',
    authorityScope: 'browser_integration'
  };
  if (file.startsWith('src/')) return {
    repositoryRole: 'maintained_engine_source',
    responsibility: 'Other maintained Engine source module; exact build/registry role is reported separately.',
    authorityScope: 'maintained_engine_source'
  };
  if (file.startsWith('runtime/adapters/')) return {
    repositoryRole: 'runtime_adapter',
    responsibility: 'Game-client state, observation or action transport adapter; host data/permission boundary.',
    authorityScope: 'runtime_integration'
  };
  if (file.startsWith('runtime/safety/')) return {
    repositoryRole: 'runtime_safety_controls',
    responsibility: 'Production runtime guard, permission or kill-switch behavior.',
    authorityScope: 'runtime_safety'
  };
  if (file.startsWith('runtime/')) return {
    repositoryRole: 'runtime_adapter',
    responsibility: 'Runtime integration module; exact build reachability is reported separately.',
    authorityScope: 'runtime_integration'
  };
  if (file.startsWith('research/capture/')) return {
    repositoryRole: 'capture_research_adapter',
    responsibility: 'Bounded capture/observation research adapter; not a substitute for a verified live host contract.',
    authorityScope: 'research_only'
  };
  if (file.startsWith('research/')) return {
    repositoryRole: 'research_adapter',
    responsibility: 'Bounded research or counterfactual helper with explicit qualification limits.',
    authorityScope: 'research_only'
  };
  if (file.startsWith('training/pipeline/')) return {
    repositoryRole: 'training_pipeline',
    responsibility: 'R273/R369 self-play, action-oracle and learning pipeline; not browser runtime code.',
    authorityScope: 'training_only'
  };
  if (file.startsWith('training/wpr/')) return {
    repositoryRole: 'wpr_training_and_population',
    responsibility: 'WPR population, feature, training and evaluation components.',
    authorityScope: 'training_only'
  };
  if (file.startsWith('training/opponents/')) return {
    repositoryRole: 'training_opponent_policy',
    responsibility: 'Simulator-only baseline/opponent policy implementations.',
    authorityScope: 'training_only'
  };
  if (file.startsWith('training/evaluation/')) return {
    repositoryRole: 'training_evaluation',
    responsibility: 'Simulator-relative strategy and training evaluation support.',
    authorityScope: 'training_only'
  };
  if (file.startsWith('training/models/')) return {
    repositoryRole: 'training_model_asset_or_provenance',
    responsibility: 'Trained/synthetic model asset or accompanying provenance; never production-qualified by presence alone.',
    authorityScope: 'training_asset'
  };
  if (file.startsWith('training/')) return {
    repositoryRole: 'training_documentation_or_support',
    responsibility: 'Training readme, metadata or supporting source.',
    authorityScope: 'training_only'
  };
  if (file.startsWith('scripts/historical_pvp_corpus/')) return {
    repositoryRole: 'historical_data_analysis_tool',
    responsibility: 'Scoped historical corpus analysis/privacy/release tooling.',
    authorityScope: 'historical_research'
  };
  if (file.startsWith('scripts/phase1/')) return {
    repositoryRole: 'phase1_capture_or_evidence_tool',
    responsibility: 'Bounded Phase 1 client capture/evidence tooling; never infer action POST permission.',
    authorityScope: 'operational_research_tool'
  };
  if (file.startsWith('scripts/')) return {
    repositoryRole: 'repository_maintenance_or_operational_script',
    responsibility: 'Build, audit, verification, release-gate or bounded workflow orchestration script.',
    authorityScope: 'repository_tooling'
  };
  if (file.startsWith('ui/src/')) return {
    repositoryRole: 'browser_product_ui',
    responsibility: 'Installable panel UI implementation and styles.',
    authorityScope: 'browser_product'
  };
  if (file.startsWith('ui/')) return {
    repositoryRole: 'browser_product_ui_support',
    responsibility: 'Browser UI package metadata, docs or build support.',
    authorityScope: 'browser_product'
  };
  if (file === 'SHA256SUMS_SOURCE.txt') return {
    repositoryRole: 'source_checksum_manifest',
    responsibility: 'Generated source checksum manifest, verified by the source-integrity workflow.',
    authorityScope: 'derived_build_manifest'
  };
  return {
    repositoryRole: 'repository_support_or_root_configuration',
    responsibility: 'Root-level repository configuration or support file; static references are listed separately.',
    authorityScope: 'repository_configuration'
  };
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
  const externalImportReferences = [];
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
        externalImportReferences.push({ from: file, specifier: item.specifier, kind: item.kind, packageName });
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
    const role = classifyRepositoryRole(file);
    const directImports = [...new Set([
      ...graph.edges.filter(edge => edge.from === file).map(edge => edge.to),
      ...importEdges.filter(edge => edge.from === file).map(edge => edge.to)
    ])].sort();
    const directExternalImports = [...new Set(externalImportReferences
      .filter(reference => reference.from === file).map(reference => reference.specifier))].sort();
    const targetMembership = Object.fromEntries(Object.entries(targetReachability).map(([target, reachable]) =>
      [target, reachableByAnyBuild.has(file) && reachable.includes(file)]));
    const consumerEvidence = consumers.map(item => ({
      from: item.from,
      kind: item.kind,
      ...(item.consumer ? { consumer: item.consumer } : {})
    })).sort((left, right) => (left.from + '::' + left.kind + '::' + (left.consumer || ''))
      .localeCompare(right.from + '::' + right.kind + '::' + (right.consumer || '')));
    return {
      path: file,
      classification,
      repositoryRole: role.repositoryRole,
      responsibility: role.responsibility,
      authorityScope: role.authorityScope,
      dynamicConsumerAssessment: /\.(?:js|cjs|mjs)$/i.test(file)
        ? 'dynamic_or_external_use_not_excluded_by_static_scan' : 'static_path_scan_only',
      bundleTargets: Object.keys(targetMembership).filter(target => targetMembership[target]).sort(),
      directImportPaths: directImports,
      externalImportSpecifiers: directExternalImports,
      consumerEvidence,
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

  const repositoryRoleCounts = Object.fromEntries([...new Set(classifications.map(item => item.repositoryRole))]
    .sort().map(role => [role, classifications.filter(item => item.repositoryRole === role).length]));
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
    repositoryRoleCount: Object.keys(repositoryRoleCounts).length,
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
      dynamicOrExternalConsumersMayExist: true,
      dynamicConsumerAssessment: 'static imports, path literals, package scripts, workflows and builder reachability are detected; runtime reflection, dynamic imports, shell-generated paths and consumers outside the repository are not proven absent',
      noFilesDeletedOrModified: true
    },
    trackedFiles,
    targets,
    targetReachability,
    summary,
    packageScriptNames,
    workflowFiles,
    classifications,
    repositoryRoleCounts,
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
    externalImportReferences,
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
    '| Path | Role | Authority scope | Classification | Registry member | Build targets | Static consumers |',
    '|---|---|---|---|---:|---|---:|',
    ...report.classifications.map(item =>
      '| ' + escapeMarkdownTableCell(item.path) + ' | ' + item.repositoryRole + ' | ' + item.authorityScope + ' | ' + item.classification + ' | '
        + (item.registryMember ? 'yes' : 'no') + ' | ' + (item.bundleTargets.join(', ') || 'none') + ' | ' + item.staticConsumerCount + ' |'
    ),
    '',
    '## Classification counts',
    '',
    '| Classification | Count |',
    '|---|---:|',
    ...[...new Set(report.classifications.map(item => item.classification))].sort()
      .map(name => '| ' + name + ' | ' + report.classifications.filter(item => item.classification === name).length + ' |'),
    '',
    '## Repository role counts',
    '',
    '| Role | Count |',
    '|---|---:|',
    ...Object.entries(report.repositoryRoleCounts).map(([name, count]) => '| ' + name + ' | ' + count + ' |'),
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
    '- Dynamic imports, runtime reflection, shell-generated paths and consumers outside the repository are not proven absent; executable files explicitly carry dynamicConsumerAssessment.',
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
