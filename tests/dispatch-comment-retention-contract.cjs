'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const retention = require('../scripts/cleanup-dispatch-comments.js');
const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/dispatch-comment-retention.yml'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '../scripts/cleanup-dispatch-comments.js'), 'utf8');

assert.equal(retention.REPOSITORY, 'AEG-1/veyra-model');
assert.equal(Object.hasOwn(retention, 'RETENTION_ISSUE_NUMBERS'), false,
  'there is no hand-maintained issue allowlist');
assert.deepEqual(retention.PIN_MARKERS, [
  '<!-- veyra-current-state -->',
  '<!-- veyra-dispatch-keep -->'
]);
assert.throws(() => retention.requireEnvironment({
  GITHUB_REPOSITORY: 'someone/else', GITHUB_TOKEN: 'token'
}), /restricted to/);
assert.throws(() => retention.requireEnvironment({
  GITHUB_REPOSITORY: 'AEG-1/veyra-model'
}), /GITHUB_TOKEN/);

const dryRun = retention.requireEnvironment({
  GITHUB_REPOSITORY: 'AEG-1/veyra-model',
  GITHUB_TOKEN: 'token',
  GITHUB_API_URL: 'https://api.github.com/'
});
assert.equal(dryRun.apply, false, 'the cleanup script defaults to dry-run');
assert.equal(dryRun.keepLatest, 6);
assert.equal(dryRun.keepPerAuthor, 2);
assert.equal(dryRun.apiUrl, 'https://api.github.com');
assert.equal(Object.hasOwn(dryRun, 'recentHours'), false,
  'there is no blanket recent-hours retention exception');

const active = retention.normalizeActiveIssues([
  { number: 10, state: 'open', body: 'issue body' },
  { number: 11, state: 'open', body: 'PR body', pull_request: { url: 'https://api.github.com/pulls/11' } },
  { number: 12, state: 'closed', body: 'archived body' },
  { number: 10, state: 'open', body: 'duplicate API row' }
]);
assert.deepEqual(active, [
  { number: 10, body: 'issue body', isPullRequest: false },
  { number: 11, body: 'PR body', isPullRequest: true }
], 'all open issues and PRs are included; closed archives remain untouched');
assert.throws(() => retention.normalizeActiveIssues({ number: 1 }), /must be an array/);
assert.throws(() => retention.normalizeActiveIssues([{ number: '1', state: 'open' }]), /invalid issue row/);
assert.deepEqual(retention.retentionTargets(active), [
  { number: 10, body: 'issue body', isPullRequest: false }
], 'retention covers every open issue but never deletes active PR discussion');
assert.throws(() => retention.retentionTargets({}), /must be an array/);

async function testOpenIssuePagination() {
  const originalFetch = global.fetch;
  const requestedUrls = [];
  global.fetch = async (url, options = {}) => {
    requestedUrls.push(String(url));
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    const page = Number(new URL(String(url)).searchParams.get('page'));
    const rows = page === 1
      ? Array.from({ length: 100 }, (_, index) => ({
        number: index + 1,
        state: 'open',
        body: 'active issue ' + (index + 1),
        ...(index === 0 ? { pull_request: { url: 'https://api.github.com/pulls/1' } } : {})
      }))
      : [
        { number: 1, state: 'open', body: 'duplicate caused by page drift' },
        { number: 101, state: 'open', body: 'last active issue' }
      ];
    return { ok: true, status: 200, json: async () => rows };
  };
  try {
    const listed = await retention.listOpenIssues('https://api.github.com', 'test-token');
    assert.equal(listed.length, 101, 'duplicate rows across pages are removed');
    assert.equal(listed.filter(issue => issue.isPullRequest).length, 1);
    assert.equal(listed.filter(issue => issue.number === 1).length, 1);
    assert.match(requestedUrls[0], /\/issues\?state=open&sort=created&direction=asc&per_page=100&page=1$/);
    assert.match(requestedUrls[1], /\/issues\?state=open&sort=created&direction=asc&per_page=100&page=2$/);
  } finally {
    global.fetch = originalFetch;
  }
}
// Run the asynchronous pagination contract after the synchronous cases below.


const comments = [
  { id: 1, user: { login: 'worker-a' }, created_at: '2026-10-01T00:00:00.000Z', body: 'fourth newest from a' },
  { id: 2, user: { login: 'worker-a' }, created_at: '2026-12-01T00:00:00.000Z', body: 'latest from a' },
  { id: 3, user: { login: 'worker-b' }, created_at: '2026-10-02T00:00:00.000Z', body: 'older from b' },
  { id: 4, user: { login: 'worker-b' }, created_at: '2026-12-12T01:00:00.000Z', body: 'recent from b' },
  { id: 5, user: { login: 'worker-c' }, created_at: '2026-09-01T00:00:00.000Z', body: '<!-- veyra-current-state -->\n<!-- veyra-dispatch-keep --> durable decision' },
  { id: 6, user: null, created_at: '2026-09-02T00:00:00.000Z', body: 'unknown author' },
  { id: 7, user: { login: 'worker-a' }, created_at: '2026-10-03T00:00:00.000Z', body: 'second newest from a' },
  { id: 8, user: { login: 'worker-a' }, created_at: '2026-08-01T00:00:00.000Z', body: 'old comment linked from another open issue' },
  { id: 9, user: { login: 'worker-z' }, created_at: 'not-a-date', body: 'invalid timestamp; retain safely' },
  { id: 10, user: { login: 'worker-a' }, created_at: '2026-10-02T00:00:00.000Z', body: 'third newest from a' },
  { id: 11, user: { login: 'worker-b' }, created_at: '2026-09-01T00:00:00.000Z', body: 'third newest from b' },
  { id: 12, user: { login: 'worker-a' }, created_at: '2026-09-30T00:00:00.000Z', body: 'unlinked fourth comment' }
];
assert.deepEqual([...retention.referencedCommentIds(
  'Important evidence: https://github.com/AEG-1/veyra-model/issues/489#issuecomment-8'
)], [8]);
const crossThreadLinks = retention.linkedCommentIdsForBodies([
  'Review evidence: https://github.com/AEG-1/veyra-model/issues/489#issuecomment-8',
  'Decision: https://github.com/AEG-1/veyra-model/pull/1205#issuecomment-7'
]);
assert.deepEqual([...crossThreadLinks].sort((a, b) => a - b), [7, 8],
  'all active issue and PR bodies protect linked comments across threads');

const selected = retention.selectRetentionSet(comments, {
  keepLatest: 7, keepPerAuthor: 2, keepIds: crossThreadLinks,
  pinMarkers: retention.PIN_MARKERS
});
assert.ok(selected.keep.has(7), 'retain old body-linked evidence');
assert.ok(selected.keep.has(8), 'retain evidence linked from another active thread');
assert.ok(selected.deleteCandidates.some(row => row.id === 2),
  'linked comments count against their author allowance');
assert.ok(selected.deleteCandidates.some(row => row.id === 10),
  'prune the third unlinked comment from worker-a');
assert.ok(selected.keep.has(4), 'retain recent worker-b comment');
assert.ok(selected.keep.has(3), 'retain second worker-b comment');
assert.ok(selected.deleteCandidates.some(row => row.id === 11),
  'prune the third unlinked comment from worker-b');
assert.ok(selected.keep.has(5), 'retain the marked canonical status snapshot');
assert.ok(selected.keep.has(6), 'retain comments whose authors are unavailable');
assert.ok(selected.keep.has(9), 'retain comments whose timestamps cannot be interpreted');
assert.ok(selected.deleteCandidates.some(row => row.id === 1));
assert.ok(selected.deleteCandidates.some(row => row.id === 12));

const foreignLinkedIdOnly = retention.selectRetentionSet(comments, {
  keepLatest: 1, keepPerAuthor: 2, keepIds: [999]
});
assert.equal(foreignLinkedIdOnly.keep.has(999), false,
  'links to comments in another thread do not inflate this thread retained count');

const singleAuthorHistory = Array.from({ length: 20 }, (_, index) => ({
  id: 100 + index,
  user: { login: 'one-worker' },
  created_at: new Date(Date.parse('2026-01-01T00:00:00.000Z') + index * 60_000).toISOString(),
  body: 'comment ' + index
}));
const globalLimit = retention.selectRetentionSet(singleAuthorHistory, {
  keepLatest: 6, keepPerAuthor: 2
});
assert.equal(globalLimit.keep.size, 2);
assert.equal(globalLimit.deleteCandidates.length, 18);

const markedTaskHistory = singleAuthorHistory.map((row, index) => ({
  ...row,
  body: index === 0 ? '<!-- veyra-dispatch-keep --> old status update' : row.body
}));
const legacyPin = retention.selectRetentionSet(markedTaskHistory, {
  keepLatest: 6, keepPerAuthor: 2, pinMarkers: retention.PIN_MARKERS
});
assert.ok(legacyPin.deleteCandidates.some(row => row.id === 100),
  'a legacy keep-only marker does not pin ordinary status chatter');
const canonicalDispatchHistory = markedTaskHistory.map(row => ({
  ...row,
  body: row.id === 100
    ? '<!-- veyra-current-state -->\n<!-- veyra-dispatch-keep --> canonical snapshot'
    : row.body
}));
const canonicalPin = retention.selectRetentionSet(canonicalDispatchHistory, {
  keepLatest: 6, keepPerAuthor: 2, pinMarkers: retention.PIN_MARKERS
});
assert.ok(canonicalPin.keep.has(100),
  'only the exact canonical snapshot carrying both markers is pinned');

const fairnessHistory = Array.from({ length: 10 }, (_, index) => ({
  id: 200 + index,
  user: { login: 'worker-' + Math.floor(index / 2) },
  created_at: new Date(Date.parse('2026-01-01T00:00:00.000Z') + index * 60_000).toISOString(),
  body: 'comment ' + index
}));
const fairness = retention.selectRetentionSet(fairnessHistory, {
  keepLatest: 6, keepPerAuthor: 2
});
assert.equal(fairness.keep.size, 6);
assert.equal(fairness.deleteCandidates.length, 4);
const keptByAuthor = new Map();
for (const row of fairnessHistory.filter(row => fairness.keep.has(row.id))) {
  keptByAuthor.set(row.user.login, (keptByAuthor.get(row.user.login) || 0) + 1);
}
assert.ok([...keptByAuthor.values()].every(count => count <= 2),
  'the hard global cap also respects the per-author ceiling');

assert.match(workflow, /schedule:/);
const triggerBlock = workflow.split(/^on:\s*$/m)[1]?.split(/^[A-Za-z][A-Za-z0-9_-]*:/m)[0] || '';
const triggerNames = [...triggerBlock.matchAll(/^  ([A-Za-z][A-Za-z0-9_-]*):/gm)].map(match => match[1]);
assert.deepEqual(triggerNames, ['workflow_dispatch', 'schedule']);
assert.match(workflow, /cron:\s*'17 \* \* \* \*'/);
assert.match(workflow, /issues: write/);
assert.match(workflow, /pull-requests: read/,
  'the scheduled job can enumerate open PR conversation threads');
assert.match(workflow, /cancel-in-progress: false/,
  'a later schedule/manual dispatch must not cancel a cleanup already in progress');
assert.match(workflow, /timeout-minutes: 30/);

assert.match(workflow, /VEYRA_COMMENT_RETENTION: apply/);
assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
assert.match(workflow, /VEYRA_COMMENT_RETENTION_KEEP_LATEST:\s*'6'/);
assert.match(workflow, /VEYRA_COMMENT_RETENTION_KEEP_PER_AUTHOR:\s*'2'/);
assert.doesNotMatch(workflow, /push:|pull_request:/,
  'ordinary source pushes and PR events never launch destructive retention directly');

assert.ok(source.includes('thread => !thread.isPullRequest'),
  'PR conversation comments are retained intact');
assert.ok(source.includes("'/issues?state=open&sort=created&direction=asc&per_page='"),
  'the full open issue and pull-request set is discovered dynamically in stable order');
assert.ok(!source.includes('RETENTION_ISSUE_NUMBERS'));
assert.ok(source.includes("'/comments?per_page=' + PAGE_SIZE + '&page=' + page;"));
assert.ok(source.includes("'/repos/' + REPOSITORY + '/issues/comments/' + comment.id"));
assert.ok(source.includes('pinMarkers: issue.number === 492 ? PIN_MARKERS : []'));
assert.ok(source.includes('pinMarkers.every(marker =>'),
  'the canonical snapshot must carry both markers');
assert.match(source, /open-issue pagination exceeded/);
assert.match(source, /comment pagination exceeded/);

testOpenIssuePagination().then(() => {
  console.log('Comment retention contract passed: discover every open issue and PR; preserve body-linked evidence and the exact #492 snapshot; cap ordinary comments at six overall and two per author.');
}).catch(error => {
  process.stderr.write(String(error?.stack || error) + '\n');
  process.exitCode = 1;
});
