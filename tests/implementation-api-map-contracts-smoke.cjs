'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const apiMapPath = path.join(root, 'docs/IMPLEMENTATION_API_BINDINGS.md');
const architecturePath = path.join(root, 'docs/PRODUCT_ARCHITECTURE_AND_GATE_MAP.md');
const apiMap = fs.readFileSync(apiMapPath, 'utf8');
const architecture = fs.readFileSync(architecturePath, 'utf8');
const moduleRegistry = JSON.parse(fs.readFileSync(
  path.join(root, 'build/module-registry.json'), 'utf8'
));

// The sibling API-reference lane (#132) owns public-export detail and
// mutable project handoff. This canary is limited to the exported boundary
// table, source-path integrity and architecture ownership crosswalk.
assert.ok(apiMap.includes('## Exported API map'),
  'API bindings must publish the implementation-facing API table');

const expectedHeaders = [
  'Logical boundary',
  'Actual entry point and source',
  'Inputs and ownership',
  'Outputs and maturity'
];

const expectedBoundaries = [
  'Native legal-action domain',
  'Offline self-play actor inventory and legal actions',
  'Scheduler-bound decision root',
  'Independent legal-sibling audit',
  'Strategic Move selector',
  'Strategic Move counterfactual evaluation',
  'WPR population contract',
  'WPR cell, calibration and matrix evaluation',
  'Headless orchestration',
  'Current-viewer state and inventory adapter',
  'Current-turn evaluation and action transport',
  'Gate P readiness and operational checks',
  'Browser decision artifact'
];

function parseCells(line, label) {
  const trimmed = line.trim();
  assert.ok(trimmed.startsWith('|') && trimmed.endsWith('|'),
    label + ' must be a pipe-delimited Markdown table row');
  return trimmed.slice(1, -1).split('|').map(cell => cell.trim());
}

const documentLines = apiMap.split(/\r?\n/);
const sectionIndex = documentLines.findIndex(line => line.trim() === '## Exported API map');
assert.notEqual(sectionIndex, -1, 'the exported API map section must exist');

const headerIndex = documentLines.findIndex((line, index) =>
  index > sectionIndex && line.trim().startsWith('| Logical boundary |'));
assert.notEqual(headerIndex, -1, 'the exported API table header must exist');

assert.deepEqual(parseCells(documentLines[headerIndex], 'API table header'), expectedHeaders,
  'the API table columns must remain stable');

const separator = documentLines[headerIndex + 1]?.trim() || '';
assert.match(separator,
  /^\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|$/,
  'the API map must remain a valid four-column Markdown table');

const rows = [];
for (let index = headerIndex + 2; index < documentLines.length; index += 1) {
  const line = documentLines[index].trim();
  if (!line.startsWith('|')) break;
  const cells = parseCells(line, 'API table row');
  assert.equal(cells.length, expectedHeaders.length,
    'each API map row must have exactly four columns');
  assert.ok(cells.every(Boolean), 'API map rows cannot contain blank cells');
  rows.push(cells);
}

assert.deepEqual(rows.map(row => row[0]), expectedBoundaries,
  'the exported API map must preserve all documented logical boundaries in order');
assert.equal(new Set(rows.map(row => row[0])).size, rows.length,
  'logical API boundaries must be unique');

const registeredModules = new Map(
  moduleRegistry.modules.map(module => [module.id, module])
);
assert.equal(registeredModules.size, moduleRegistry.modules.length,
  'module registry IDs must be unique');

const documentedSourcePaths = new Set(rows.flatMap(row => sourcePathsFrom(row[1])));
for (const sourcePath of documentedSourcePaths) {
  const module = registeredModules.get(sourcePath);
  assert.ok(module,
    'documented API source must belong to the checksum-pinned module registry: ' + sourcePath);
  assert.equal(module.type, 'js',
    'documented API source must be registered as a JavaScript module: ' + sourcePath);
  assert.match(module.sha256, /^[0-9a-f]{64}$/,
    'registered API source must have a SHA-256 identity: ' + sourcePath);
  assert.ok(Number.isSafeInteger(module.bytes) && module.bytes > 0,
    'registered API source must declare a positive byte count: ' + sourcePath);
}

function sourcePathsFrom(entryCell) {
  const pattern = /(?:src|runtime|training|research)\/[A-Za-z0-9_./-]+\.js/g;
  return [...entryCell.matchAll(pattern)].map(match => match[0]);
}

for (const [boundary, entryCell, , maturity] of rows) {
  const sourcePaths = sourcePathsFrom(entryCell);
  assert.ok(sourcePaths.length > 0,
    boundary + ' must name at least one concrete source module');
  assert.equal(new Set(sourcePaths).size, sourcePaths.length,
    boundary + ' must not repeat a source path');

  const sourceContents = sourcePaths.map(sourcePath => {
    const absolutePath = path.resolve(root, sourcePath);
    const relativePath = path.relative(root, absolutePath);
    assert.ok(relativePath && relativePath !== '..'
      && !relativePath.startsWith('..' + path.sep)
      && !path.isAbsolute(relativePath),
    boundary + ' source path must stay inside the repository: ' + sourcePath);
    assert.ok(fs.statSync(absolutePath).isFile(),
      boundary + ' source module must exist: ' + sourcePath);
    return fs.readFileSync(absolutePath, 'utf8');
  });

  const symbols = [...entryCell.matchAll(/\*\*([A-Za-z_$][A-Za-z0-9_$]*)\*\*/g)]
    .map(match => match[1]);
  if (boundary !== 'Browser decision artifact') {
    assert.ok(symbols.length > 0,
      boundary + ' must identify at least one concrete entry point');
  }

  for (const symbol of symbols) {
    // The extraction regex restricts symbols to JavaScript identifiers.
    const symbolPattern = new RegExp('\\b' + symbol + '\\b');
    assert.ok(sourceContents.some(source => symbolPattern.test(source)),
      boundary + ' entry point is absent from its documented source module(s): ' + symbol);
  }

  assert.match(maturity, /\b(?:implemented|partial|research(?:-only)?|non-production)\b/i,
    boundary + ' must state an implementation-maturity boundary');
}

// Cross-check the API map against the architecture component inventory. This
// closes the gap where each document can pass its own drift checks while API
// boundaries become orphaned from the product's logical component ownership.
const architectureComponents = [
  'Canonical mechanics and state',
  'Decision-root and legal-action boundary',
  'Strategic Move',
  'WPR',
  'Evidence and qualification',
  'Orchestration and runtime adapters',
  'UI and build/package boundary'
];
const architectureLines = architecture.split(/\r?\n/);
const componentHeaderIndex = architectureLines.findIndex(line =>
  line.trim() === '| Component | Primary responsibility | Current implementation surface | Must not become |');
assert.notEqual(componentHeaderIndex, -1,
  'architecture component ownership table must exist');

const componentRows = [];
for (let index = componentHeaderIndex + 2; index < architectureLines.length; index += 1) {
  const line = architectureLines[index].trim();
  if (!line.startsWith('|')) break;
  const cells = parseCells(line, 'architecture component row');
  assert.equal(cells.length, 4, 'architecture component rows must have four columns');
  assert.ok(cells.every(Boolean), 'architecture component rows cannot contain blank cells');
  componentRows.push(cells);
}
assert.deepEqual(componentRows.map(row => row[0]), architectureComponents,
  'architecture component ownership must remain complete, unique and ordered');

const apiOwnership = new Map([
  ['Native legal-action domain', {
    primary: 'Canonical mechanics and state',
    supporting: ['Decision-root and legal-action boundary']
  }],
  ['Offline self-play actor inventory and legal actions', {
    primary: 'Decision-root and legal-action boundary',
    supporting: []
  }],
  ['Scheduler-bound decision root', {
    primary: 'Decision-root and legal-action boundary',
    supporting: []
  }],
  ['Independent legal-sibling audit', {
    primary: 'Decision-root and legal-action boundary',
    supporting: []
  }],
  ['Strategic Move selector', { primary: 'Strategic Move', supporting: [] }],
  ['Strategic Move counterfactual evaluation', {
    primary: 'Strategic Move',
    supporting: ['Canonical mechanics and state', 'Decision-root and legal-action boundary']
  }],
  ['WPR population contract', { primary: 'WPR', supporting: [] }],
  ['WPR cell, calibration and matrix evaluation', {
    primary: 'WPR',
    supporting: ['Evidence and qualification']
  }],
  ['Headless orchestration', {
    primary: 'Orchestration and runtime adapters',
    supporting: []
  }],
  ['Current-viewer state and inventory adapter', {
    primary: 'Orchestration and runtime adapters',
    supporting: []
  }],
  ['Current-turn evaluation and action transport', {
    primary: 'Orchestration and runtime adapters',
    supporting: []
  }],
  ['Gate P readiness and operational checks', {
    primary: 'Evidence and qualification',
    supporting: ['Orchestration and runtime adapters']
  }],
  ['Browser decision artifact', {
    primary: 'UI and build/package boundary',
    supporting: []
  }]
]);

assert.deepEqual([...apiOwnership.keys()], expectedBoundaries,
  'every API boundary must have one explicit crosswalk entry in API-map order');
const architectureComponentSet = new Set(architectureComponents);
const primaryOwners = new Set();
const coveredComponents = new Set();
for (const [boundary, ownership] of apiOwnership) {
  assert.ok(rows.some(row => row[0] === boundary),
    'crosswalk references an API boundary absent from the API map: ' + boundary);
  assert.ok(ownership && typeof ownership.primary === 'string' && ownership.primary,
    boundary + ' must have exactly one primary architecture owner');
  assert.ok(Array.isArray(ownership.supporting),
    boundary + ' supporting architecture owners must be an array');
  const owners = [ownership.primary, ...ownership.supporting];
  assert.equal(new Set(owners).size, owners.length,
    boundary + ' must not repeat an architecture owner or classify one as both primary and supporting');
  for (const owner of owners) {
    assert.ok(architectureComponentSet.has(owner),
      boundary + ' maps to an unknown architecture component: ' + owner);
    coveredComponents.add(owner);
  }
  primaryOwners.add(ownership.primary);
}
assert.deepEqual([...coveredComponents].sort(), [...architectureComponentSet].sort(),
  'every architecture component must own at least one documented API boundary');
assert.deepEqual([...primaryOwners].sort(), [...architectureComponentSet].sort(),
  'every architecture component must be the primary owner of at least one documented API boundary');

const ownershipSectionIndex = architectureLines.findIndex(line =>
  line.trim() === '### API-to-component ownership crosswalk');
assert.notEqual(ownershipSectionIndex, -1,
  'architecture document must publish the API-to-component ownership crosswalk');
const ownershipHeaderIndex = architectureLines.findIndex((line, index) =>
  index > ownershipSectionIndex
    && line.trim() === '| API boundary | Primary component | Supporting component(s) |');
assert.notEqual(ownershipHeaderIndex, -1,
  'API ownership crosswalk must publish its three-column table header');
assert.match(architectureLines[ownershipHeaderIndex + 1]?.trim() || '',
  /^\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|\s*:?-{3,}:?\s*\|$/,
  'API ownership crosswalk must remain a valid three-column Markdown table');

const documentedOwnershipRows = [];
for (let index = ownershipHeaderIndex + 2; index < architectureLines.length; index += 1) {
  const line = architectureLines[index].trim();
  if (!line.startsWith('|')) break;
  const cells = parseCells(line, 'API ownership crosswalk row');
  assert.equal(cells.length, 3,
    'each API ownership crosswalk row must have exactly three columns');
  assert.ok(cells.every(Boolean),
    'API ownership crosswalk rows cannot contain blank cells');
  const supporting = cells[2] === '—' ? [] : cells[2].split('; ');
  documentedOwnershipRows.push([cells[0], cells[1], supporting]);
}
const expectedOwnershipRows = [...apiOwnership].map(([boundary, ownership]) => [
  boundary,
  ownership.primary,
  ownership.supporting
]);
assert.deepEqual(documentedOwnershipRows, expectedOwnershipRows,
  'documented API ownership, primary/supporting roles and API-map order must match the executable crosswalk');
assert.equal(new Set(documentedOwnershipRows.map(row => row[0])).size,
  expectedBoundaries.length,
  'each API boundary must appear exactly once in the documented ownership crosswalk');

const componentSurfaces = new Map(componentRows.map(([component, , surface]) => [
  component,
  surface
]));
for (const [boundary, entryCell] of rows) {
  const ownership = apiOwnership.get(boundary);
  const owners = [ownership.primary, ...ownership.supporting];
  const ownerSurfaces = owners.map(owner => componentSurfaces.get(owner));
  for (const sourcePath of sourcePathsFrom(entryCell)) {
    const sourceDirectory = sourcePath.slice(0, sourcePath.lastIndexOf('/') + 1);
    assert.ok(ownerSurfaces.some(surface =>
      surface.includes(sourcePath) || surface.includes(sourceDirectory)),
    boundary + ' source path must be represented by a primary or supporting architecture implementation surface: '
      + sourcePath);
  }
}

assert.match(apiMap, /## Reading the maturity column/);
assert.match(apiMap, /does not mean its inputs are source-authenticated/);
assert.match(apiMap, /does not mean its inputs are source-authenticated, its evidence qualifies a gate/);

console.log(
  'Implementation API map contract passed: 12 logical boundaries, registered source paths, entry-point names, maturity labels and seven-component ownership crosswalk'
);
