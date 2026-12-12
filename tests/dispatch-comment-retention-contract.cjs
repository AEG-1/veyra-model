'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const retention = require('../scripts/cleanup-dispatch-comments.js');
const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/dispatch-comment-retention.yml'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '../scripts/cleanup-dispatch-comments.js'), 'utf8');

assert.equal(retention.REPOSITORY, 'AEG-1/veyra-model');
assert.equal(retention.DISPATCH_ISSUE_NUMBER, 492);
assert.throws(() => retention.requireEnvironment({
  GITHUB_REPOSITORY: 'someone/else', GITHUB_TOKEN: 'token'
}), /restricted to/);
const dryRun = retention.requireEnvironment({
  GITHUB_REPOSITORY: 'AEG-1/veyra-model', GITHUB_TOKEN: 'token'
});
assert.equal(dryRun.apply, false, 'the cleanup script defaults to dry-run');
assert.equal(dryRun.keepLatest, 12);
assert.equal(dryRun.recentHours, 24);

const now = Date.parse('2026-12-12T12:00:00.000Z');
const comments = [
  { id: 1, user: { login: 'worker-a' }, created_at: '2026-10-01T00:00:00.000Z', body: 'old analysis' },
  { id: 2, user: { login: 'worker-a' }, created_at: '2026-12-01T00:00:00.000Z', body: 'latest from a' },
  { id: 3, user: { login: 'worker-b' }, created_at: '2026-10-02T00:00:00.000Z', body: 'old ping' },
  { id: 4, user: { login: 'worker-b' }, created_at: '2026-12-12T01:00:00.000Z', body: 'recent' },
  { id: 5, user: { login: 'worker-c' }, created_at: '2026-09-01T00:00:00.000Z', body: '<!-- veyra-dispatch-keep --> durable decision' },
  { id: 6, user: null, created_at: '2026-09-02T00:00:00.000Z', body: 'unknown author' },
  { id: 7, user: { login: 'worker-a' }, created_at: '2026-10-03T00:00:00.000Z', body: 'duplicate progress ping' }
];
const selected = retention.selectRetentionSet(comments, { keepLatest: 1, recentHours: 24, now });
assert.ok(selected.keep.has(2), 'retain the newest comment from each author');
assert.ok(selected.keep.has(4), 'retain all comments in the grace window');
assert.ok(selected.keep.has(5), 'retain explicitly pinned decisions');
assert.ok(selected.keep.has(6), 'retain comments whose authors are unavailable');
assert.ok(selected.deleteCandidates.some(row => row.id === 1));
assert.ok(selected.deleteCandidates.some(row => row.id === 7));
assert.ok(selected.deleteCandidates.some(row => row.id === 3),
  'an older comment from an author is pruned when their newest comment is retained');

assert.match(workflow, /schedule:/);
assert.match(workflow, /cron:\s*'17 \\* \\* \\* \\*'/,
  'dispatch retention runs hourly at minute 17');
assert.match(workflow, /issues: write/);
assert.match(workflow, /VEYRA_DISPATCH_CLEANUP: apply/);
assert.doesNotMatch(workflow, /workflow_dispatch:/,
  'retention is scheduled; it does not recreate a general manual dispatch entry point');
assert.ok(source.includes("const url = apiUrl + '/repos/' + REPOSITORY + '/issues/' + DISPATCH_ISSUE_NUMBER"),
  'the only list scope is the fixed dispatch issue comments endpoint');
assert.ok(source.includes("+ '/comments?per_page=100&page=' + page;"),
  'the cleanup paginates issue comments rather than another resource');
assert.ok(source.includes("const url = config.apiUrl + '/repos/' + REPOSITORY + '/issues/comments/' + comment.id;"),
  'the only DELETE target is an individual issue comment');
assert.match(source, /VEYRA_DISPATCH_CLEANUP === 'apply'/);

console.log('Dispatch comment retention contract passed: keep latest/per-author/recent/pinned messages; delete only stale #492 comments.');
