'use strict';

const REPOSITORY = 'AEG-1/veyra-model';

// Active canonical work threads only. Closed predecessor/evidence archives
// (for example #252) remain untouched.
const RETENTION_ISSUE_NUMBERS = Object.freeze([
  492, 489, 488, 487, 491, 564, 494, 495, 496,
  815, 816, 817, 818, 821, 823, 824, 825, 829,
  1088, 1133, 1158, 1205
]);
const PIN_MARKERS = ['<!-- veyra-current-state -->', '<!-- veyra-dispatch-keep -->'];

function positiveInteger(value, fallback, label, maximum) {
  const parsed = value == null || value === '' ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new TypeError(label + ' must be an integer in [1,' + maximum + ']');
  }
  return parsed;
}

function requireEnvironment(environment = process.env) {
  if (environment.GITHUB_REPOSITORY !== REPOSITORY) {
    throw new Error('comment retention is restricted to ' + REPOSITORY);
  }
  const token = environment.GITHUB_TOKEN || environment.GH_TOKEN;
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('GITHUB_TOKEN is required');
  }
  return {
    token,
    apiUrl: String(environment.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, ''),
    keepLatest: positiveInteger(environment.VEYRA_COMMENT_RETENTION_KEEP_LATEST, 6,
      'VEYRA_COMMENT_RETENTION_KEEP_LATEST', 100),
    keepPerAuthor: positiveInteger(environment.VEYRA_COMMENT_RETENTION_KEEP_PER_AUTHOR, 2,
      'VEYRA_COMMENT_RETENTION_KEEP_PER_AUTHOR', 100),
    apply: environment.VEYRA_COMMENT_RETENTION === 'apply'
  };
}

async function githubRequest(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const detail = response.status === 404 ? 'not found'
      : response.status === 403 ? 'permission or rate limit denied' : 'GitHub API request failed';
    throw new Error(detail + ' (' + response.status + ')');
  }
  if (response.status === 204) return null;
  return response.json();
}

async function getIssueBody(apiUrl, token, issueNumber) {
  const issue = await githubRequest(
    apiUrl + '/repos/' + REPOSITORY + '/issues/' + issueNumber,
    token
  );
  if (!issue || typeof issue !== 'object') {
    throw new TypeError('issue response is invalid for #' + issueNumber);
  }
  return typeof issue.body === 'string' ? issue.body : '';
}

async function listIssueComments(apiUrl, token, issueNumber) {
  const comments = [];
  for (let page = 1; page <= 100; page += 1) {
    const url = apiUrl + '/repos/' + REPOSITORY + '/issues/' + issueNumber
      + '/comments?per_page=100&page=' + page;
    const rows = await githubRequest(url, token);
    if (!Array.isArray(rows)) {
      throw new TypeError('GitHub issue comments response must be an array for #' + issueNumber);
    }
    comments.push(...rows);
    if (rows.length < 100) return comments;
  }
  throw new RangeError('comment pagination exceeded 100 pages for #' + issueNumber
    + '; refusing partial cleanup');
}

function referencedCommentIds(issueBody) {
  return new Set([...String(issueBody || '').matchAll(/issuecomment-(\d+)/g)]
    .map(match => Number(match[1])));
}

function linkedCommentIdsForBodies(issueBodies) {
  const ids = new Set();
  for (const body of issueBodies) {
    for (const id of referencedCommentIds(body)) ids.add(id);
  }
  return ids;
}

function selectRetentionSet(comments, {
  keepLatest, keepPerAuthor = 2, keepIds = [], pinMarkers = []
}) {
  const ordered = comments.slice().sort((a, b) => {
    const left = Date.parse(a.created_at);
    const right = Date.parse(b.created_at);
    const leftTime = Number.isFinite(left) ? left : 0;
    const rightTime = Number.isFinite(right) ? right : 0;
    return rightTime - leftTime || Number(b.id) - Number(a.id);
  });
  const commentIds = new Set(ordered.map(row => row.id));
  const protectedIds = new Set();
  for (const id of keepIds) {
    if (commentIds.has(id)) protectedIds.add(id);
  }

  // Body-linked evidence, the explicitly pinned #492 snapshot, and rows whose
  // author/timestamp cannot safely be interpreted are outside the ordinary cap.
  const validAuthor = row => typeof row.user?.login === 'string' && row.user.login.length > 0;
  const validTimestamp = row => Number.isFinite(Date.parse(row.created_at));
  for (const row of ordered) {
    if (!validAuthor(row) || !validTimestamp(row)
        || (pinMarkers.length > 0 && pinMarkers.every(marker => String(row.body || '').includes(marker)))) {
      protectedIds.add(row.id);
    }
  }

  const keep = new Set(protectedIds);
  const retainedByAuthor = new Map();
  for (const row of ordered) {
    if (!protectedIds.has(row.id) || !validAuthor(row) || !validTimestamp(row)) continue;
    const author = row.user.login;
    retainedByAuthor.set(author, (retainedByAuthor.get(author) || 0) + 1);
  }

  // First retain up to the per-contributor allowance, newest first. Then
  // enforce a hard global cap on ordinary comments; the protected evidence
  // above is never removed even when it alone exceeds the cap.
  for (const row of ordered) {
    if (protectedIds.has(row.id)) continue;
    const author = row.user.login;
    const retainedCount = retainedByAuthor.get(author) || 0;
    if (retainedCount < keepPerAuthor) {
      keep.add(row.id);
      retainedByAuthor.set(author, retainedCount + 1);
    }
  }

  const protectedCount = protectedIds.size;
  const ordinaryLimit = Math.max(0, keepLatest - protectedCount);
  const ordinaryKept = ordered.filter(row => keep.has(row.id) && !protectedIds.has(row.id));
  for (const row of ordinaryKept.slice(ordinaryLimit)) keep.delete(row.id);

  return {
    keep,
    deleteCandidates: ordered.filter(row => !keep.has(row.id))
  };
}
async function main(environment = process.env) {
  const config = requireEnvironment(environment);
  const [issueBodies, commentsByIssue] = await Promise.all([
    Promise.all(RETENTION_ISSUE_NUMBERS.map(issueNumber =>
      getIssueBody(config.apiUrl, config.token, issueNumber))),
    Promise.all(RETENTION_ISSUE_NUMBERS.map(issueNumber =>
      listIssueComments(config.apiUrl, config.token, issueNumber)))
  ]);
  // A canonical issue may link to an evidence/review comment in another
  // active issue. Protect every body-linked comment across the whole allowlist.
  const linkedCommentIds = linkedCommentIdsForBodies(issueBodies);
  const summaries = [];
  for (let index = 0; index < RETENTION_ISSUE_NUMBERS.length; index += 1) {
    const issueNumber = RETENTION_ISSUE_NUMBERS[index];
    const comments = commentsByIssue[index];
    const retention = selectRetentionSet(comments, {
      keepLatest: config.keepLatest,
      keepPerAuthor: config.keepPerAuthor,
      keepIds: linkedCommentIds,
      // The durable cross-workstream snapshot is the only comment pinned by
      // marker. Task-thread evidence must be linked from its canonical issue
      // body; a marker on repetitive status comments cannot disable pruning.
      pinMarkers: issueNumber === 492 ? PIN_MARKERS : []
    });
    const summary = {
      issue: issueNumber,
      totalComments: comments.length,
      retainedComments: retention.keep.size,
      eligibleForDeletion: retention.deleteCandidates.length
    };
    summaries.push(summary);
    if (!config.apply) continue;
    for (let batchIndex = 0; batchIndex < retention.deleteCandidates.length; batchIndex += 5) {
      const batch = retention.deleteCandidates.slice(batchIndex, batchIndex + 5);
      await Promise.all(batch.map(comment => {
        const url = config.apiUrl + '/repos/' + REPOSITORY + '/issues/comments/' + comment.id;
        return githubRequest(url, config.token, { method: 'DELETE' });
      }));
    }
    summary.deletedComments = retention.deleteCandidates.length;
  }
  process.stdout.write(JSON.stringify({
    repository: REPOSITORY,
    mode: config.apply ? 'apply' : 'dry_run',
    issues: summaries,
    keepLatest: config.keepLatest,
    keepPerAuthor: config.keepPerAuthor
  }) + '\n');
}
if (require.main === module) {
  main().catch(error => {
    process.stderr.write(String(error?.message || error) + '\n');
    process.exitCode = 1;
  });
}

module.exports = {
  REPOSITORY,
  RETENTION_ISSUE_NUMBERS,
  PIN_MARKERS,
  requireEnvironment,
  referencedCommentIds,
  linkedCommentIdsForBodies,
  selectRetentionSet
};
