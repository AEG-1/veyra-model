'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const apiMapPath = path.join(root, 'docs/IMPLEMENTATION_API_BINDINGS.md');
const apiMap = fs.readFileSync(apiMapPath, 'utf8');
const moduleRegistry = JSON.parse(fs.readFileSync(
  path.join(root, 'build/module-registry.json'), 'utf8'
));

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

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sourcePathsFrom(entryCell) {
  const pattern = /(?:src|runtime|training)\/[A-Za-z0-9_./-]+\.js/g;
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
    const symbolPattern = new RegExp('\\b' + escapeRegExp(symbol) + '\\b');
    assert.ok(sourceContents.some(source => symbolPattern.test(source)),
      boundary + ' entry point is absent from its documented source module(s): ' + symbol);
  }

  assert.match(maturity, /\b(?:implemented|partial|research(?:-only)?|non-production)\b/i,
    boundary + ' must state an implementation-maturity boundary');
}

assert.match(apiMap, /## Reading the maturity column/);
assert.match(apiMap, /does not mean its inputs are source-authenticated/);
assert.match(apiMap, /does not mean its inputs are source-authenticated, its evidence qualifies a gate/);

console.log(
  'Implementation API map contract passed: 12 logical boundaries, registered source paths, entry-point names and maturity labels'
);
