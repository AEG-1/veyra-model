'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const retention = require('../scripts/cleanup-dispatch-comments.js');
const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/dispatch-comment-retention.yml'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '../scripts/cleanup-dispatch-comments.js'), 'utf8');

assert.equal(retention.REPOSITORY, 'AEG-1/veyra-model');
assert.deepEqual(retention.RETENTION_ISSUE_NUMBERS, [492, 489, 488, 487, 491, 564, 494, 495, 496]);
assert.ok(!retention.RETENTION_ISSUE_NUMBERS.includes(252),
  'closed predecessor/evidence issue #252 remains an archive');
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
  { id: 7, user: { login: 'worker-a' }, created_at: '2026-10-03T00:00:00.000Z', body: 'duplicate progress ping' },
  { id: 8, user: { login: 'worker-a' }, created_at: '2026-08-01T00:00:00.000Z', body: 'old comment linked from issue body' },
  { id: 9, user: { login: 'worker-z' }, created_at: 'not-a-date', body: 'invalid timestamp; retain safely' },
  { id: 10, user: { login: 'worker-a' }, created_at: '2026-10-04T00:00:00.000Z', body: 'unlinked duplicate progress ping' }
];
assert.deepEqual([...retention.referencedCommentIds(
  'Important evidence: https://github.com/AEG-1/veyra-model/issues/489#issuecomment-8'
)], [8]);
const crossThreadLinks = retention.linkedCommentIdsForBodies([
  'Review evidence: https://github.com/AEG-1/veyra-model/issues/489#issuecomment-8',
  'Mechanics decision: https://github.com/AEG-1/veyra-model/issues/492#issuecomment-7'
]);
assert.deepEqual([...crossThreadLinks].sort((a, b) => a - b), [7, 8],
  'all active issue bodies protect linked comments, even when linked cross-thread');


const selected = retention.selectRetentionSet(comments, {
  keepLatest: 1, recentHours: 24, now, keepIds: crossThreadLinks
});
assert.ok(selected.keep.has(2), 'retain the newest comment from each author');
assert.ok(selected.keep.has(4), 'retain all comments in the grace window');
assert.ok(selected.keep.has(5), 'retain explicitly pinned decisions');
assert.ok(selected.keep.has(6), 'retain comments whose authors are unavailable');
assert.ok(selected.keep.has(8), 'retain old evidence comments linked from the canonical issue body');
assert.ok(selected.keep.has(7), 'retain a comment linked from a different active issue body');
assert.ok(selected.keep.has(9), 'retain comments whose timestamps cannot be safely interpreted');
assert.ok(selected.deleteCandidates.some(row => row.id === 1));
assert.equal(selected.deleteCandidates.some(row => row.id === 7), false,
  'old comments linked from another active issue are preserved');
assert.ok(selected.deleteCandidates.some(row => row.id === 10),
  'old unlinked duplicate progress comments remain eligible for pruning');
const foreignLinkedIdOnly = retention.selectRetentionSet(comments, {
  keepLatest: 1, recentHours: 24, now, keepIds: [999]
});
assert.equal(foreignLinkedIdOnly.keep.has(999), false,
  'links to comments in other threads do not inflate this issue retained count');

assert.ok(selected.deleteCandidates.some(row => row.id === 3),
  'an older comment from an author is pruned when their newest comment is retained');

assert.match(workflow, /schedule:/);
assert.match(workflow, /cron:\\s*'17 \\* \\* \\* \\*'/,
  'comment retention runs hourly at minute 17');
assert.match(workflow, /issues: write/);
assert.match(workflow, /VEYRA_COMMENT_RETENTION: apply/);
assert.doesNotMatch(workflow, /workflow_dispatch:/,
  'retention is scheduled; it does not create another manual dispatch entry point');
assert.ok(source.includes("const url = apiUrl + '/repos/' + REPOSITORY + '/issues/' + issueNumber"),
  'comment pagination is restricted to the fixed active-thread allowlist');
assert.ok(source.includes("'/repos/' + REPOSITORY + '/issues/' + issueNumber"),
  'issue bodies and comment lists are fetched only for a whitelisted issue');
assert.ok(source.includes("+ '/comments?per_page=100&page=' + page;"),
  'the cleanup paginates the active issue comments');
assert.ok(source.includes("const url = config.apiUrl + '/repos/' + REPOSITORY + '/issues/comments/' + comment.id;"),
  'the only DELETE target is an individual issue comment');
assert.match(source, /RETENTION_ISSUE_NUMBERS/);
assert.match(source, /issuecomment-\\(\\d+\\)/);

console.log('Active issue comment retention contract passed: preserve recent/latest/per-author/linked/pinned/unknown comments; prune only stale eligible comments on the canonical work threads.');
