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
assert.equal(dryRun.keepPerAuthor, 3);
assert.equal(Object.hasOwn(dryRun, 'recentHours'), false,
  'there is no blanket recent-hours retention exception');

const now = Date.parse('2026-12-12T12:00:00.000Z');
const comments = [
  { id: 1, user: { login: 'worker-a' }, created_at: '2026-10-01T00:00:00.000Z', body: 'fourth newest from a' },
  { id: 2, user: { login: 'worker-a' }, created_at: '2026-12-01T00:00:00.000Z', body: 'latest from a' },
  { id: 3, user: { login: 'worker-b' }, created_at: '2026-10-02T00:00:00.000Z', body: 'older from b' },
  { id: 4, user: { login: 'worker-b' }, created_at: '2026-12-12T01:00:00.000Z', body: 'recent from b' },
  { id: 5, user: { login: 'worker-c' }, created_at: '2026-09-01T00:00:00.000Z', body: '<!-- veyra-current-state -->\n<!-- veyra-dispatch-keep --> durable decision' },
  { id: 6, user: null, created_at: '2026-09-02T00:00:00.000Z', body: 'unknown author' },
  { id: 7, user: { login: 'worker-a' }, created_at: '2026-10-03T00:00:00.000Z', body: 'second newest from a' },
  { id: 8, user: { login: 'worker-a' }, created_at: '2026-08-01T00:00:00.000Z', body: 'old comment linked from issue body' },
  { id: 9, user: { login: 'worker-z' }, created_at: 'not-a-date', body: 'invalid timestamp; retain safely' },
  { id: 10, user: { login: 'worker-a' }, created_at: '2026-10-04T00:00:00.000Z', body: 'third newest from a' },
  { id: 11, user: { login: 'worker-b' }, created_at: '2026-09-01T00:00:00.000Z', body: 'third newest from b' },
  { id: 12, user: { login: 'worker-a' }, created_at: '2026-09-30T00:00:00.000Z', body: 'unlinked fourth comment' }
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
  keepLatest: 1, keepPerAuthor: 3, keepIds: crossThreadLinks,
  pinMarkers: retention.PIN_MARKERS
});
assert.ok(selected.keep.has(2), 'retain the newest comment from worker-a');
assert.ok(selected.keep.has(7), 'retain the second-newest comment from worker-a');
assert.ok(selected.keep.has(10), 'retain the third-newest comment from worker-a');
assert.ok(selected.keep.has(4), 'retain recent context because it is within the per-author limit');
assert.ok(selected.keep.has(11), 'retain the third-newest comment from worker-b');
assert.ok(selected.keep.has(5), 'retain explicitly pinned decisions');
assert.ok(selected.keep.has(6), 'retain comments whose authors are unavailable');
assert.ok(selected.keep.has(8), 'retain old evidence comments linked from the canonical issue body');
assert.ok(selected.keep.has(9), 'retain comments whose timestamps cannot be safely interpreted');
assert.ok(selected.deleteCandidates.some(row => row.id === 1),
  'prune the fourth-newest unlinked comment from worker-a');
assert.ok(selected.deleteCandidates.some(row => row.id === 12),
  'recentness alone does not preserve a fourth comment from the same author');
assert.equal(selected.deleteCandidates.some(row => row.id === 7), false,
  'old comments linked from another active issue are preserved');
const foreignLinkedIdOnly = retention.selectRetentionSet(comments, {
  keepLatest: 1, keepPerAuthor: 3, keepIds: [999]
});
assert.equal(foreignLinkedIdOnly.keep.has(999), false,
  'links to comments in other threads do not inflate this issue retained count');

// The global limit keeps 12 overall even when one author dominates a thread.
const singleAuthorHistory = Array.from({ length: 20 }, (_, index) => ({
  id: 100 + index,
  user: { login: 'one-worker' },
  created_at: new Date(Date.parse('2026-01-01T00:00:00.000Z') + index * 60_000).toISOString(),
  body: 'comment ' + index
}));
const globalLimit = retention.selectRetentionSet(singleAuthorHistory, {
  keepLatest: 12, keepPerAuthor: 3
});
assert.equal(globalLimit.keep.size, 12);
assert.equal(globalLimit.deleteCandidates.length, 8);

// Task-thread pin markers no longer exempt old status updates from retention.
const markedTaskHistory = singleAuthorHistory.map((row, index) => ({
  ...row,
  body: index === 0 ? '<!-- veyra-dispatch-keep --> old status update' : row.body
}));
const taskThreadRetention = retention.selectRetentionSet(markedTaskHistory, {
  keepLatest: 12, keepPerAuthor: 3
});
assert.ok(taskThreadRetention.deleteCandidates.some(row => row.id === 100),
  'a legacy keep marker on a task-thread comment does not defeat retention');
const legacyDispatchRetention = retention.selectRetentionSet(markedTaskHistory, {
  keepLatest: 12, keepPerAuthor: 3, pinMarkers: retention.PIN_MARKERS
});
assert.ok(legacyDispatchRetention.deleteCandidates.some(row => row.id === 100),
  'a legacy keep-only #492 status comment does not bypass retention');
const canonicalDispatchHistory = markedTaskHistory.map(row => ({
  ...row,
  body: row.id === 100
    ? '<!-- veyra-current-state -->\\n<!-- veyra-dispatch-keep --> canonical snapshot'
    : row.body
}));
const dispatchRetention = retention.selectRetentionSet(canonicalDispatchHistory, {
  keepLatest: 12, keepPerAuthor: 3, pinMarkers: retention.PIN_MARKERS
});
assert.ok(dispatchRetention.keep.has(100),
  'only the canonical #492 snapshot carrying both markers is pinned');

// Contributor fairness can exceed the global 12 when five authors each have
// three recent comments: three per author takes precedence over that floor.
const authorFairnessHistory = Array.from({ length: 15 }, (_, index) => ({
  id: 200 + index,
  user: { login: 'worker-' + Math.floor(index / 3) },
  created_at: new Date(Date.parse('2026-01-01T00:00:00.000Z') + index * 60_000).toISOString(),
  body: 'comment ' + index
}));
const authorFairness = retention.selectRetentionSet(authorFairnessHistory, {
  keepLatest: 12, keepPerAuthor: 3
});
assert.equal(authorFairness.keep.size, 15);
assert.equal(authorFairness.deleteCandidates.length, 0);

assert.match(workflow, /schedule:/);
const triggerBlock = workflow.split(/^on:\s*$/m)[1]?.split(/^[A-Za-z][A-Za-z0-9_-]*:/m)[0] || '';
const triggerNames = [...triggerBlock.matchAll(/^  ([A-Za-z][A-Za-z0-9_-]*):/gm)].map(match => match[1]);
assert.deepEqual(triggerNames, ['workflow_dispatch', 'schedule'],
  'comment retention permits scheduled and explicit operator cleanup only');
assert.match(workflow, /cron:\s*'17 \* \* \* \*'/,
  'comment retention runs hourly at minute 17');
assert.match(workflow, /issues: write/);
assert.match(workflow, /VEYRA_COMMENT_RETENTION: apply/);
assert.match(workflow, /github\.ref == 'refs\/heads\/main'/,
  'destructive cleanup is restricted to the protected main ref even for manual dispatch');
assert.match(workflow, /VEYRA_COMMENT_RETENTION_KEEP_LATEST:\s*'12'/);
assert.match(workflow, /VEYRA_COMMENT_RETENTION_KEEP_PER_AUTHOR:\s*'3'/);
assert.doesNotMatch(workflow, /VEYRA_COMMENT_RETENTION_RECENT_HOURS/,
  'the old 24-hour exception is removed');
assert.match(workflow, /workflow_dispatch:/,
  'operators can run the bounded cleanup immediately after a policy change');
assert.doesNotMatch(workflow, /push:|pull_request:/,
  'ordinary code pushes and PRs never trigger destructive comment cleanup');
assert.ok(source.includes('pinMarkers: issueNumber === 492 ? PIN_MARKERS : []'),
  'only the maintained dispatch snapshot is marker-pinned');
assert.ok(source.includes('pinMarkers.every(marker => String(row.body || \'\').includes(marker))'),
  'the canonical snapshot must carry every required marker; a legacy keep marker alone is insufficient');
assert.deepEqual(retention.PIN_MARKERS, ['<!-- veyra-current-state -->', '<!-- veyra-dispatch-keep -->'],
  'the pinned snapshot must identify itself as the unique current-state comment');
assert.ok(source.includes("const url = apiUrl + '/repos/' + REPOSITORY + '/issues/' + issueNumber"),
  'comment pagination is restricted to the fixed active-thread allowlist');
assert.ok(source.includes("'/repos/' + REPOSITORY + '/issues/' + issueNumber"),
  'issue bodies and comment lists are fetched only for a whitelisted issue');
assert.ok(source.includes("+ '/comments?per_page=100&page=' + page;"),
  'the cleanup paginates the active issue comments');
assert.ok(source.includes("const url = config.apiUrl + '/repos/' + REPOSITORY + '/issues/comments/' + comment.id;"),
  'the only DELETE target is an individual issue comment');
assert.match(source, /RETENTION_ISSUE_NUMBERS/);
assert.match(source, /issuecomment-\(\\d\+\)/);

console.log('Active issue comment retention contract passed: preserve latest 12 overall, latest 3 per author, body-linked evidence, the marked #492 snapshot, unknown and undated comments; prune superseded task-thread updates.');
