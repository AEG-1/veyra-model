'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const plan = fs.readFileSync(path.join(root, 'PLAN.md'), 'utf8');
const architecture = fs.readFileSync(
  path.join(root, 'docs/PRODUCT_ARCHITECTURE_AND_GATE_MAP.md'),
  'utf8'
);
const apiMap = fs.readFileSync(
  path.join(root, 'docs/IMPLEMENTATION_API_BINDINGS.md'),
  'utf8'
);

function requireText(document, fragment, label) {
  assert.ok(
    document.includes(fragment),
    label + ' is missing required architecture contract text: ' + fragment
  );
}

function requirePattern(document, pattern, label) {
  assert.match(document, pattern, label + ' is missing required architecture contract');
}

// Anchor the implementation-facing documents to the locked requirements plan.
requireText(plan, '# VEYRA — OPERATING PLAN 06 (LOCKED)', 'PLAN.md');
requireText(plan, '## 4. Product architecture and decision contracts', 'PLAN.md');
requireText(plan, '## 5. Gate map and dependencies', 'PLAN.md');
requireText(plan, 'Only Gate E can authorize activation', 'PLAN.md');

requireText(
  architecture,
  '82b4c33264ecac373e300b597f4f5993b06df5fda02b84a9407ec5eb4874d08a',
  'architecture authority pin'
);
const planHashMatch = architecture.match(/locked SHA-256 \u0060([0-9a-f]{64})\u0060/i);
assert.ok(planHashMatch, 'architecture must declare the locked Plan SHA-256');
assert.equal(
  crypto.createHash('sha256').update(plan, 'utf8').digest('hex'),
  planHashMatch[1],
  'architecture authority pin must match the exact PLAN.md bytes'
);
requireText(architecture, '## 1. Product boundary and operating matrix', 'architecture document');

// Keep the six operating cells explicit; never collapse controller topologies.
for (const mode of ['1v1', '5v5']) {
  requirePattern(
    architecture,
    new RegExp('\\| ' + mode + ' \\| Engine vs game-managed Defense AI \\|'),
    mode + ' Engine-versus-Defense-AI cell'
  );
  requirePattern(
    architecture,
    new RegExp('\\| ' + mode + ' \\| Engine-controlled actor and game-managed teammates vs Defense AI \\|'),
    mode + ' game-managed-teammate cell'
  );
  requirePattern(
    architecture,
    new RegExp('\\| ' + mode + ' \\| Engine vs Engine \\|'),
    mode + ' Engine-versus-Engine cell'
  );
}

// Logical component boundaries must remain present in the architecture map.
for (const component of [
  'Canonical mechanics and state',
  'Decision-root and legal-action boundary',
  'Strategic Move',
  'WPR',
  'Evidence and qualification',
  'Orchestration and runtime adapters',
  'UI and build/package boundary'
]) {
  requireText(architecture, '| ' + component + ' |', component + ' ownership row');
}

// These contracts bind implementation interfaces to reproducible inputs/outputs.
for (const contract of [
  'Engine identity',
  'Population contract',
  'Decision root',
  'Legal-action set',
  'Observation and feature vector',
  'Strategic Move result',
  'WPR model and calibration',
  'WPR final evaluation',
  'Gate evidence receipt',
  'Runtime/host contract',
  'Production release manifest'
]) {
  requireText(architecture, '| ' + contract + ' |', contract + ' contract row');
}

// Enforce the full gate inventory without manufacturing a new dependency.
for (const gate of [
  '**A — Strategic Move**',
  '**B Stage 1 — synthetic tournament**',
  '**B Stage 2 — source-backed Strategic Move Elo**',
  '**C — WPR**',
  '**Q — final Engine quality**',
  '**P — production readiness**',
  '**D — source verification**',
  '**E — activation**',
  '**X — external comparison**'
]) {
  requireText(architecture, gate, gate + ' gate-map row');
}

// Preserve the Plan's dependency path in the rendered gate graph.
for (const edge of [
  'GateA --> GateQ',
  'GateB1 --> GateQ',
  'GateC --> GateQ',
  'GateQ --> GateP',
  'GateP --> GateD',
  'GateD --> GateB2',
  'GateB2 --> GateD2',
  'GateD2 --> GateE'
]) {
  requireText(architecture, edge, 'gate dependency edge');
}

// Gate state labels must distinguish absence, scheduling and actual failure.
for (const state of [
  '**PASS:**',
  '**BLOCKED:**',
  '**DEFERRED:**',
  '**NOT RUN:**',
  '**INCOMPLETE:**',
  '**FAILED:**'
]) {
  requireText(architecture, state, 'gate-state vocabulary');
}

// All ten independent Plan §9 claims must remain independently represented.
for (const claim of [
  'training_complete',
  'policy_qualified',
  'wpr_qualified',
  'synthetic_strength_qualified',
  'external_near_sota_qualified',
  'source_verified',
  'strategic_move_elo_qualified',
  'production_ready',
  'final_engine_qualified',
  'production_activated'
]) {
  requireText(architecture, claim, 'Plan §9 completion claim');
}

// Keep critical trust boundaries visible in the implementation-facing map.
for (const invariant of [
  'only the explicit Plan 06 Gate E decision',
  'a successful source response or source-linked committed event',
  'Unknown, absent, explicit null, zero, false, malformed and parse failure remain distinguishable',
  'CI pass, legacy receipt or synthetic fixture can independently promote a gate',
  'ambiguous POST outcomes require reconciliation rather than blind retry',
  'Popularity signals (class pick share, skill-use frequency, matchup prevalence, player popularity and historical human win rates) are not policy-change triggers',
  'changes require a rules/mechanics change, explicit policy objective or measured decision-performance evidence'
]) {
  requireText(
    architecture + '\n' + apiMap,
    invariant,
    'trust-boundary invariant'
  );
}

// The API map must remain a companion implementation surface, not a second plan.
requireText(apiMap, '# Implementation API bindings and maturity', 'API map');
requireText(apiMap, '## Exported API map', 'API map');
requireText(apiMap, '## Plan 06 identity and ancestry invariants', 'API map identity boundary');

// Cross-check architecture ownership boundaries against the locked Plan §4 sections.
const planArchitectureSection = plan.slice(
  plan.indexOf('## 4. Product architecture and decision contracts'),
  plan.indexOf('## 5. Gate map and dependencies')
);
assert.ok(
  planArchitectureSection.startsWith('## 4. Product architecture and decision contracts'),
  'Plan §4 section must be present'
);
const planArchitectureHeadings = planArchitectureSection
  .split(/\r?\n/)
  .filter(line => line.startsWith('### '))
  .map(line => line.slice(4));
assert.deepEqual(planArchitectureHeadings, [
  'Canonical mechanics and state',
  'Actor-bound decision roots and legal actions',
  'Strategic Move selector',
  'WPR outcome model',
  'Evidence and reproducibility'
], 'Plan §4 architecture boundaries must remain complete and ordered');

// Parse the architecture tables structurally, not only by searching for labels.
function parseMarkdownTable(document, headerLine, expectedHeaders, label) {
  const lines = document.split(/\r?\n/);
  const headerIndex = lines.findIndex(line => line.trim() === headerLine);
  assert.notEqual(headerIndex, -1, label + ' table header must exist');

  function cells(line) {
    const trimmed = line.trim();
    assert.ok(trimmed.startsWith('|') && trimmed.endsWith('|'),
      label + ' table rows must use pipe-delimited Markdown');
    return trimmed.slice(1, -1).split('|').map(cell => cell.trim());
  }

  assert.deepEqual(cells(lines[headerIndex]), expectedHeaders,
    label + ' table headers must remain stable');
  assert.ok(
    /^\|(?:\s*:?-{3,}:?\s*\|)+$/.test(lines[headerIndex + 1].trim()),
    label + ' table must retain a Markdown separator row'
  );

  const rows = [];
  for (let index = headerIndex + 2; index < lines.length; index += 1) {
    if (!lines[index].trim().startsWith('|')) break;
    const row = cells(lines[index]);
    assert.equal(row.length, expectedHeaders.length,
      label + ' row has the wrong number of columns: ' + lines[index]);
    assert.ok(row.every(Boolean),
      label + ' rows cannot contain blank cells: ' + lines[index]);
    rows.push(row);
  }
  return rows;
}

function assertOrderedFirstColumn(rows, expected, label) {
  const actual = rows.map(row => row[0]);
  assert.deepEqual(actual, expected, label + ' rows must be complete, unique and ordered');
  assert.equal(new Set(actual).size, actual.length, label + ' rows must be unique');
}

const populationRows = parseMarkdownTable(
  architecture,
  '| Mode | Operating configuration |',
  ['Mode', 'Operating configuration'],
  'population matrix'
);
assert.deepEqual(populationRows, [
  ['1v1', 'Engine vs game-managed Defense AI'],
  ['1v1', 'Engine-controlled actor and game-managed teammates vs Defense AI'],
  ['1v1', 'Engine vs Engine'],
  ['5v5', 'Engine vs game-managed Defense AI'],
  ['5v5', 'Engine-controlled actor and game-managed teammates vs Defense AI'],
  ['5v5', 'Engine vs Engine']
], 'population matrix must retain all six canonical cells in Plan order');

const componentRows = parseMarkdownTable(
  architecture,
  '| Component | Primary responsibility | Current implementation surface | Must not become |',
  ['Component', 'Primary responsibility', 'Current implementation surface', 'Must not become'],
  'component ownership'
);
assertOrderedFirstColumn(componentRows, [
  'Canonical mechanics and state',
  'Decision-root and legal-action boundary',
  'Strategic Move',
  'WPR',
  'Evidence and qualification',
  'Orchestration and runtime adapters',
  'UI and build/package boundary'
], 'component ownership');

const contractRows = parseMarkdownTable(
  architecture,
  '| Contract | Required bound information | Validation / failure behavior |',
  ['Contract', 'Required bound information', 'Validation / failure behavior'],
  'interface contract'
);
assertOrderedFirstColumn(contractRows, [
  'Engine identity',
  'Population contract',
  'Decision root',
  'Legal-action set',
  'Observation and feature vector',
  'Strategic Move result',
  'WPR model and calibration',
  'WPR final evaluation',
  'Gate evidence receipt',
  'Runtime/host contract',
  'Production release manifest'
], 'interface contract');

const gateRows = parseMarkdownTable(
  architecture,
  '| Gate | Purpose and entry conditions | Required evidence and exit condition | Dependency / present state |',
  ['Gate', 'Purpose and entry conditions', 'Required evidence and exit condition', 'Dependency / present state'],
  'gate map'
);
assertOrderedFirstColumn(gateRows, [
  '**A — Strategic Move**',
  '**B Stage 1 — synthetic tournament**',
  '**B Stage 2 — source-backed Strategic Move Elo**',
  '**C — WPR**',
  '**Q — final Engine quality**',
  '**P — production readiness**',
  '**D — source verification**',
  '**E — activation**',
  '**X — external comparison**'
], 'gate map');

// Compare the documented implementation gate inventory to Plan §5 itself.
// The display wording may clarify terminology, but gate identity and order may not drift.
const planGateRows = parseMarkdownTable(
  plan,
  '| Gate | Meaning | Evidence boundary |',
  ['Gate', 'Meaning', 'Evidence boundary'],
  'Plan §5 gate map'
);
const gateKey = value => value.replace(/\*\*/g, '').split(' — ')[0].trim().toLowerCase();
assert.deepEqual(
  planGateRows.map(row => gateKey(row[0])),
  gateRows.map(row => gateKey(row[0])),
  'implementation gate inventory must match Plan §5 identities and order'
);

// Pin the plan-defining evidence boundary of every gate without duplicating
// numerical thresholds or turning implementation smoke into qualification.
const gateRequirements = [
  ['A', ['Tier 0 root admission', 'independent canonical holdouts']],
  ['B Stage 1', ['Paired, seat-swapped', 'Root-disjoint held-out tournament outcomes']],
  ['B Stage 2', ['Gate D source admission/replay', 'Admitted source cohort']],
  ['C', ['Annex A v2 sample floor', 'separate WPR candidate']],
  ['Q', ['same exact frozen Engine/policy/WPR/config artifact hashes', 'six-population requirements']],
  ['P', ['After Q, before D', 'live action submission remains disabled']],
  ['D', ['read-only source-verification work', 'cannot close before B Stage 2', 'DEFERRED / NOT RUN']],
  ['E', ['only this gate can lift the submission hard lock']],
  ['X', ['Independent of internal gate sequence', 'near-state-of-the-art claim']]
];
for (const [key, fragments] of gateRequirements) {
  const row = gateRows.find(candidate => gateKey(candidate[0]) === key.toLowerCase());
  assert.ok(row, 'architecture gate row must exist for ' + key);
  const body = row.slice(1).join(' ');
  for (const fragment of fragments) {
    assert.ok(
      body.toLowerCase().includes(fragment.toLowerCase()),
      key + ' gate row is missing its Plan evidence boundary: ' + fragment
    );
  }
}

for (const row of gateRows) {
  assert.match(
    row[3],
    /\*\*(?:PASS|BLOCKED|DEFERRED|NOT CLAIMED|NOT RUN|INCOMPLETE|FAILED)\b/,
    'each gate must have an explicit recognized current-state label: ' + row[0]
  );
}

// The gate flow must preserve the exact internal dependency chain.
// Gate X is deliberately independent and must not be wired into this chain.
const gateGraph = architecture.match(/\u0060{3}mermaid\s*\nflowchart TD\n([\s\S]*?)\n\u0060{3}/);
assert.ok(gateGraph, 'architecture document must contain the gate dependency graph');
const graphGateEdges = gateGraph[1]
  .split(/\r?\n/)
  .map(line => line.trim())
  .map(line => {
    const match = line.match(/^(Gate[A-Z0-9]+)\s+-->\s+(Gate[A-Z0-9]+)(?:\[.*\])?$/);
    return match ? match[1] + ' --> ' + match[2] : null;
  })
  .filter(Boolean);
assert.deepEqual(graphGateEdges, [
  'GateA --> GateQ',
  'GateB1 --> GateQ',
  'GateC --> GateQ',
  'GateQ --> GateP',
  'GateP --> GateD',
  'GateD --> GateB2',
  'GateB2 --> GateD2',
  'GateD2 --> GateE'
], 'gate diagram must retain the Plan 06 dependency edges and order');
assert.ok(!gateGraph[1].includes('GateX'),
  'Gate X must remain independent of the internal qualification/activation chain');

requireText(
  plan,
  'A, B Stage 1 and C development/qualification → Q → P → D admission/replay → B Stage 2 → D closeout → E',
  'Plan 06 dependency order'
);
requireText(
  architecture,
  '[Implementation API bindings and maturity](IMPLEMENTATION_API_BINDINGS.md)',
  'architecture-to-API companion link'
);

requireText(
  architecture,
  '### Live integration handoff',
  'durable architecture/live status boundary'
);
requireText(
  architecture,
  '[canonical current work status](../work/STATUS.md)',
  'canonical live status handoff link'
);
assert.doesNotMatch(
  architecture,
  /actions\/runs\/\d+/,
  'architecture design must not embed mutable workflow-run history'
);
assert.doesNotMatch(
  architecture,
  /\bPR\s+#\d+|#\d{2,}\b/,
  'architecture design must not duplicate mutable pull-request ownership'
);
assert.doesNotMatch(
  architecture,
  /\b(?:head|commit)\s+\u0060[0-9a-f]{7,40}\u0060/i,
  'architecture design must not pin mutable branch or commit heads'
);
// Internal architecture links must continue to resolve after file moves/renames.
const localMarkdownLinks = [...architecture.matchAll(/\[[^\]]+\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)]
  .map(match => match[1])
  .filter(target => !/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith('#'));
for (const target of localMarkdownLinks) {
  const withoutFragment = target.split(/[?#]/, 1)[0];
  const resolved = path.resolve(root, 'docs', decodeURIComponent(withoutFragment));
  assert.ok(
    resolved.startsWith(root + path.sep),
    'architecture link must remain inside the repository: ' + target
  );
  assert.ok(
    fs.existsSync(resolved) && fs.statSync(resolved).isFile(),
    'architecture link target must exist: ' + target
  );
}



console.log(
  'Plan 06 architecture/gate-map contract smoke passed: six populations, seven components, eleven contracts, nine gates, dependency order, six gate states, ten completion claims and trust boundaries'
);
