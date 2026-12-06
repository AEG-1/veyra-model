'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const architecture = fs.readFileSync(
  path.join(root, 'docs/PRODUCT_ARCHITECTURE_AND_GATE_MAP.md'),
  'utf8'
);

// This graph is a runtime trust/authorization contract, not the evidence
// lineage graph. It intentionally contains one reconciliation feedback edge.
function parseRuntimeTrustFlow() {
  const heading = '### Runtime decision and trust flow';
  const headingIndex = architecture.indexOf(heading);
  assert.notEqual(headingIndex, -1, 'runtime trust-flow section must exist');

  const fenceStart = architecture.indexOf('```mermaid', headingIndex);
  assert.notEqual(fenceStart, -1, 'runtime trust-flow section must contain a Mermaid graph');
  const bodyStart = architecture.indexOf('\n', fenceStart);
  const fenceEnd = architecture.indexOf('\n```', bodyStart);
  assert.ok(fenceEnd > bodyStart, 'runtime trust-flow Mermaid graph must be closed');

  const lines = architecture.slice(bodyStart + 1, fenceEnd)
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  const direction = lines.shift();
  assert.equal(direction, 'flowchart LR', 'runtime trust flow must remain left-to-right');

  const edges = [];
  const labels = new Map();
  const nodeIds = new Set();

  function rememberLabel(id, label) {
    nodeIds.add(id);
    if (!label) return;
    const previous = labels.get(id);
    assert.ok(previous === undefined || previous === label,
      'runtime trust-flow node label must be stable for ' + id);
    labels.set(id, label);
  }

  for (const line of lines) {
    const match = line.match(
      /^([A-Za-z][A-Za-z0-9_]*)(?:\[([^\]]+)\])?\s+-->(?:\|([^|]+)\|)?\s*([A-Za-z][A-Za-z0-9_]*)(?:\[([^\]]+)\])?$/
    );
    assert.ok(match, 'runtime trust-flow edge must use an explicit supported form: ' + line);
    const [, from, fromLabel, edgeLabel, to, toLabel] = match;
    rememberLabel(from, fromLabel);
    rememberLabel(to, toLabel);
    edges.push({ from, to, label: edgeLabel ? edgeLabel.trim() : null });
  }

  assert.ok(edges.length > 0, 'runtime trust flow must contain directed edges');
  return { edges, labels, nodeIds };
}

function sorted(values) {
  return [...values].sort();
}

function inboundSources(graph, target) {
  return sorted(graph.edges
    .filter(edge => edge.to === target)
    .map(edge => edge.from));
}

function edgeKey(edge) {
  return [edge.from, edge.label || '', edge.to].join(' -> ');
}

const flow = parseRuntimeTrustFlow();
const expectedLabels = {
  Host: 'Host observation',
  Adapter: 'Read-only state adapter',
  Snapshot: 'Authenticated decision-time snapshot',
  Root: 'Root and scheduler binding',
  Actions: 'Native complete action domain',
  Selector: 'Strategic Move selector',
  Review: 'Selected action and trace',
  Guard: 'Independent release and turn guard',
  Transport: 'Action transport',
  Accepted: 'Accepted response / committed event',
  Reconcile: 'Fresh state read and reconciliation',
  Journal: 'Redacted provenance journal',
  Locked: 'No submission; remain stopped'
};

assert.deepEqual(sorted(flow.nodeIds), sorted(Object.keys(expectedLabels)),
  'runtime trust flow must retain the complete and only canonical node inventory');
assert.deepEqual(sorted(flow.labels.keys()), sorted(Object.keys(expectedLabels)),
  'every runtime trust-flow node must have one explicit stable label');
for (const [id, label] of Object.entries(expectedLabels)) {
  assert.equal(flow.labels.get(id), label,
    'runtime trust-flow node ' + id + ' must remain labelled "' + label + '"');
}

const expectedEdges = [
  { from: 'Host', to: 'Adapter', label: null },
  { from: 'Adapter', to: 'Snapshot', label: null },
  { from: 'Snapshot', to: 'Root', label: null },
  { from: 'Root', to: 'Actions', label: null },
  { from: 'Actions', to: 'Selector', label: null },
  { from: 'Selector', to: 'Review', label: null },
  { from: 'Review', to: 'Guard', label: null },
  { from: 'Guard', to: 'Transport', label: 'authorized only after Gate E' },
  { from: 'Transport', to: 'Accepted', label: null },
  { from: 'Transport', to: 'Reconcile', label: 'ambiguous' },
  { from: 'Reconcile', to: 'Snapshot', label: null },
  { from: 'Accepted', to: 'Journal', label: null },
  { from: 'Guard', to: 'Locked', label: 'not authorized' }
];
assert.deepEqual(sorted(flow.edges.map(edgeKey)), sorted(expectedEdges.map(edgeKey)),
  'runtime trust flow must retain the exact guarded, accepted and reconciliation edges');

const expectedInbound = {
  Host: [],
  Adapter: ['Host'],
  Snapshot: ['Adapter', 'Reconcile'],
  Root: ['Snapshot'],
  Actions: ['Root'],
  Selector: ['Actions'],
  Review: ['Selector'],
  Guard: ['Review'],
  Transport: ['Guard'],
  Accepted: ['Transport'],
  Reconcile: ['Transport'],
  Journal: ['Accepted'],
  Locked: ['Guard']
};
for (const [target, expected] of Object.entries(expectedInbound)) {
  assert.deepEqual(inboundSources(flow, target), sorted(expected),
    target + ' must receive only its documented runtime trust-flow inputs');
}

// Only the independent guard can reach transport. Gate E is explicit on the
// sole authorization edge; the other guard outcome is the locked/no-submit path.
const transportEdge = flow.edges.find(edge => edge.from === 'Guard' && edge.to === 'Transport');
assert.equal(transportEdge?.label, 'authorized only after Gate E');
const lockedEdge = flow.edges.find(edge => edge.from === 'Guard' && edge.to === 'Locked');
assert.equal(lockedEdge?.label, 'not authorized');
assert.deepEqual(sorted(flow.edges.filter(edge => edge.from === 'Guard').map(edge => edge.to)),
  ['Locked', 'Transport']);

// An ambiguous transport result reconciles through a fresh read back to the
// snapshot. It is not an acceptance and cannot write the provenance journal.
assert.equal(
  flow.edges.find(edge => edge.from === 'Transport' && edge.to === 'Reconcile')?.label,
  'ambiguous'
);
assert.deepEqual(sorted(flow.edges.filter(edge => edge.from === 'Reconcile').map(edge => edge.to)),
  ['Snapshot']);
assert.deepEqual(sorted(flow.edges.filter(edge => edge.from === 'Transport').map(edge => edge.to)),
  ['Accepted', 'Reconcile']);
assert.deepEqual(sorted(flow.edges.filter(edge => edge.from === 'Accepted').map(edge => edge.to)),
  ['Journal']);
assert.equal(flow.edges.some(edge => edge.from === 'Reconcile' && edge.to === 'Journal'), false);

// The only feedback edge is the declared reconciliation return to a fresh
// snapshot. Removing it must leave an acyclic decision/transport flow.
const feedbackEdges = flow.edges.filter(edge => edge.from === 'Reconcile' && edge.to === 'Snapshot');
assert.equal(feedbackEdges.length, 1, 'exactly one reconciliation feedback edge is permitted');
const adjacency = new Map();
for (const edge of flow.edges) {
  if (edge.from === 'Reconcile' && edge.to === 'Snapshot') continue;
  if (!adjacency.has(edge.from)) adjacency.set(edge.from, []);
  adjacency.get(edge.from).push(edge.to);
}
const visitState = new Map();
function visit(node) {
  const state = visitState.get(node) || 0;
  assert.notEqual(state, 1, 'runtime trust flow has an unexpected cycle at ' + node);
  if (state === 2) return;
  visitState.set(node, 1);
  for (const next of adjacency.get(node) || []) visit(next);
  visitState.set(node, 2);
}
for (const node of flow.nodeIds) visit(node);

// All runtime states must be reachable from the host observation. This also
// catches disconnected authorization or receipt side paths.
const reachable = new Set();
function markReachable(node) {
  if (reachable.has(node)) return;
  reachable.add(node);
  for (const edge of flow.edges.filter(candidate => candidate.from === node)) {
    markReachable(edge.to);
  }
}
markReachable('Host');
assert.deepEqual(
  sorted([...flow.nodeIds].filter(node => !reachable.has(node))),
  [],
  'every runtime trust-flow node must be reachable from Host'
);

const runtimeHeadingIndex = architecture.indexOf('### Runtime decision and trust flow');
const runtimeFenceStart = architecture.indexOf('```mermaid', runtimeHeadingIndex);
const flowEnd = architecture.indexOf('\n```', runtimeFenceStart);
assert.ok(flowEnd > -1, 'runtime trust-flow graph closing fence must exist');
const postGraph = architecture.slice(flowEnd + '\n```'.length);
assert.match(postGraph,
  /The present product remains on the locked side of this flow\./,
  'architecture must state that the present runtime remains locked');
assert.match(postGraph,
  /do not imply that a live host adapter is complete or that any live request may be sent/i,
  'architecture must not imply that this graph authorizes a live request');

console.log(
  'Plan 06 runtime trust-flow contract passed: 13 labelled nodes, 13 guarded edges, ' +
  'Gate E-only transport authorization, accepted-event journaling and one reconciliation feedback path'
);
