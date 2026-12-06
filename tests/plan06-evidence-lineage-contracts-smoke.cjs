'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const architecture = fs.readFileSync(
  path.join(root, 'docs/PRODUCT_ARCHITECTURE_AND_GATE_MAP.md'),
  'utf8'
);

// This canary covers only the internal evidence-lineage graph. Gate X is an
// independent Plan 06 §5 claim gate and remains covered by the separate
// plan06-architecture-gate-map-contracts-smoke.cjs contract.
function parseEvidenceFlow() {
  const heading = '### Evidence lineage and data flow';
  const headingIndex = architecture.indexOf(heading);
  assert.notEqual(headingIndex, -1, 'evidence-lineage section must exist');

  const fenceStart = architecture.indexOf('```mermaid', headingIndex);
  assert.notEqual(fenceStart, -1, 'evidence-lineage section must contain a Mermaid graph');
  const bodyStart = architecture.indexOf('\n', fenceStart);
  const fenceEnd = architecture.indexOf('\n```', bodyStart);
  assert.ok(fenceEnd > bodyStart, 'evidence-lineage Mermaid graph must be closed');

  const lines = architecture.slice(bodyStart + 1, fenceEnd)
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  const direction = lines.shift();
  assert.equal(direction, 'flowchart TD', 'evidence-lineage flow must remain top-down');

  const edges = [];
  const labels = new Map();
  const nodeIds = new Set();

  function rememberLabel(id, label) {
    nodeIds.add(id);
    if (!label) return;
    const previous = labels.get(id);
    assert.ok(previous === undefined || previous === label,
      'evidence-flow node label must be stable for ' + id);
    labels.set(id, label);
  }

  for (const line of lines) {
    const match = line.match(
      /^([A-Za-z][A-Za-z0-9_]*)(?:\[([^\]]+)\])?\s+-->(?:\|([^|]+)\|)?\s*([A-Za-z][A-Za-z0-9_]*)(?:\[([^\]]+)\])?$/
    );
    assert.ok(match, 'evidence-flow edge must use an explicit supported form: ' + line);
    const [, from, fromLabel, edgeLabel, to, toLabel] = match;
    rememberLabel(from, fromLabel);
    rememberLabel(to, toLabel);
    edges.push([from, to, edgeLabel ? edgeLabel.trim() : null]);
  }

  assert.ok(edges.length > 0, 'evidence-lineage graph must contain directed edges');
  return { edges, labels, nodeIds };
}

function inboundSources(graph, target) {
  return graph.edges
    .filter(edge => edge[1] === target)
    .map(edge => edge[0])
    .sort();
}

const evidence = parseEvidenceFlow();
const expectedLabels = {
  Rules: 'Canonical rules, state and scheduler',
  Root: 'Decision root and provenance',
  Domain: 'Complete legal-action domain',
  Move: 'Strategic Move ranking',
  Result: 'Decision result and trace',
  Sim: 'Deterministic match simulator and native reducers',
  CounterSim: 'Action counterfactual and rollout simulator',
  Counterfactual: 'Engine-generated paired action counterfactual and rollout outcomes',
  Outcomes: 'Paired match outcomes and terminal labels',
  Tier: 'Evidence-tier and root-lineage receipts',
  Data: 'Population-specific datasets',
  Train: 'WPR model fit',
  Select: 'Model selection on disjoint roots',
  Frozen: 'Frozen per-cell model',
  Cal: 'Held-out calibration on disjoint roots',
  Eval: 'Final holdout evaluation on untouched roots',
  GateA: 'Gate A evidence',
  GateB1: 'Gate B Stage 1 paired, seat-swapped, root-disjoint synthetic tournament',
  GateC: 'Gate C evidence',
  GateQ: 'Gate Q exact-hash matrix',
  GateP: 'Gate P package readiness',
  GateD: 'Gate D read-only source admission and replay',
  GateB2: 'Gate B Stage 2',
  GateD2: 'Gate D closeout',
  GateE: 'Gate E explicit activation'
};

assert.deepEqual([...evidence.nodeIds].sort(), Object.keys(expectedLabels).sort(),
  'internal evidence-lineage graph must retain its complete and only canonical node inventory');
assert.deepEqual([...evidence.labels.keys()].sort(), Object.keys(expectedLabels).sort(),
  'every evidence graph node must have one explicit stable label');
for (const [id, label] of Object.entries(expectedLabels)) {
  assert.equal(evidence.labels.get(id), label,
    'evidence-flow node ' + id + ' must remain labelled "' + label + '"');
}

// Every internal non-source artifact/gate must accept evidence only from the
// predecessor stages specified by Plan 06. This rejects hidden bypasses.
const expectedInbound = {
  Root: ['Rules'],
  Domain: ['Root'],
  CounterSim: ['Domain', 'Rules'],
  Counterfactual: ['CounterSim'],
  Move: ['Counterfactual', 'Domain'],
  Result: ['Move'],
  Sim: ['Rules'],
  Outcomes: ['Sim'],
  Tier: ['Outcomes'],
  Data: ['Tier'],
  Train: ['Data'],
  Select: ['Data'],
  Frozen: ['Select', 'Train'],
  Cal: ['Frozen'],
  Eval: ['Cal', 'Frozen'],
  GateA: ['Result'],
  GateB1: ['Outcomes', 'Tier'],
  GateC: ['Eval'],
  GateQ: ['GateA', 'GateB1', 'GateC'],
  GateP: ['GateQ'],
  GateD: ['GateP'],
  GateB2: ['GateD'],
  GateD2: ['GateB2'],
  GateE: ['GateD2']
};
assert.equal(Object.keys(expectedInbound).length, 24);
for (const [target, expected] of Object.entries(expectedInbound)) {
  assert.deepEqual(inboundSources(evidence, target), expected,
    target + ' must receive only its Plan 06 predecessor evidence');
}

// Evidence lineage is a directed ancestry graph, not a feedback network.
// Reject cycles even if a future graph refactor keeps the expected labels.
const adjacency = new Map();
for (const [from, to] of evidence.edges) {
  if (!adjacency.has(from)) adjacency.set(from, []);
  adjacency.get(from).push(to);
}
const visitState = new Map();
function visit(node) {
  const state = visitState.get(node) || 0;
  assert.notEqual(state, 1, 'evidence-lineage graph must not contain a cycle at ' + node);
  if (state === 2) return;
  visitState.set(node, 1);
  for (const next of adjacency.get(node) || []) visit(next);
  visitState.set(node, 2);
}
for (const node of evidence.nodeIds) visit(node);

// Every node in this internal evidence-lineage graph must be connected to
// canonical Rules; Gate X is intentionally outside this separate graph.
const reachable = new Set();
function markReachable(node) {
  if (reachable.has(node)) return;
  reachable.add(node);
  for (const next of adjacency.get(node) || []) markReachable(next);
}
assert.ok(evidence.nodeIds.has('Rules'), 'canonical Rules source node must exist');
markReachable('Rules');
assert.deepEqual(
  [...evidence.nodeIds].filter(node => !reachable.has(node)).sort(),
  [],
  'every internal evidence-lineage node must be reachable from canonical Rules'
);

assert.ok(architecture.includes("This diagram is the internal evidence-lineage graph only. Gate X remains an independent external-comparison claim gate covered by the separate gate-map contract; it is intentionally omitted from this internal lineage graph and has no dependency edge into Q/P/D/E."),
  'architecture must scope this diagram to internal evidence lineage and keep Gate X independent');

assert.match(architecture,
  /Training, model selection, calibration and final-test roots are pairwise disjoint by ancestry, cluster and initial-state identity/,
  'architecture must preserve the four-way root-independence invariant');

console.log(
  'Plan 06 internal evidence-lineage semantic contract passed: 25 labelled nodes, 24 exact predecessor sets, acyclic provenance and full reachability from canonical Rules'
);
