'use strict';

const REPOSITORY = 'AEG-1/veyra-model';
const PIN_MARKERS = ['<!-- veyra-current-state -->', '<!-- veyra-dispatch-keep -->'];
const PAGE_SIZE = 100;
const MAX_PAGES = 100;
const COMMENT_FETCH_CONCURRENCY = 5;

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

// GitHub's issues endpoint also returns pull requests. Discover every open
// thread at runtime; no canonical-issue allowlist needs to be maintained.
function normalizeActiveIssues(rows) {
  if (!Array.isArray(rows)) {
    throw new TypeError('GitHub open-issues response must be an array');
  }
  const seen = new Set();
  const active = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object'
        || !Number.isSafeInteger(row.number) || row.number < 1) {
      throw new TypeError('GitHub open-issues response contains an invalid issue row');
    }
    if (row.state !== 'open' || seen.has(row.number)) continue;
    seen.add(row.number);
    active.push({
      number: row.number,
      body: typeof row.body === 'string' ? row.body : '',
      isPullRequest: Boolean(row.pull_request)
    });
  }
  return active;
}

async function listOpenIssues(apiUrl, token) {
  const issues = [];
  const seen = new Set();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    // Creation order is stable when comments update issue.updated_at during
    // pagination; newly opened threads append rather than reshuffle old pages.
    const url = apiUrl + '/repos/' + REPOSITORY
      + '/issues?state=open&sort=created&direction=asc&per_page=' + PAGE_SIZE + '&page=' + page;
    const rows = await githubRequest(url, token);
    if (!Array.isArray(rows)) {
      throw new TypeError('GitHub open-issues response must be an array');
    }
    for (const issue of normalizeActiveIssues(rows)) {
      if (seen.has(issue.number)) continue;
      seen.add(issue.number);
      issues.push(issue);
    }
    if (rows.length < PAGE_SIZE) return issues;
  }
  throw new RangeError('open-issue pagination exceeded ' + MAX_PAGES
    + ' pages; refusing partial cleanup');
}

async function listIssueComments(apiUrl, token, issueNumber) {
  const comments = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = apiUrl + '/repos/' + REPOSITORY + '/issues/' + issueNumber
      + '/comments?per_page=' + PAGE_SIZE + '&page=' + page;
    const rows = await githubRequest(url, token);
    if (!Array.isArray(rows)) {
      throw new TypeError('GitHub issue comments response must be an array for #' + issueNumber);
    }
    comments.push(...rows);
    if (rows.length < PAGE_SIZE) return comments;
  }
  throw new RangeError('comment pagination exceeded ' + MAX_PAGES
    + ' pages for #' + issueNumber + '; refusing partial cleanup');
}

async function mapInBatches(items, batchSize, worker) {
  const results = [];
  for (let offset = 0; offset < items.length; offset += batchSize) {
    const batch = items.slice(offset, offset + batchSize);
    results.push(...await Promise.all(batch.map(worker)));
  }
  return results;
}

function referencedCommentIds(issueBody) {
  return new Set([...String(issueBody || '').matchAll(/issuecomment-(\d+)/g)]
    .map(match => Number(match[1])));
}

function retentionTargets(activeThreads) {
  if (!Array.isArray(activeThreads)) {
    throw new TypeError('active thread discovery must be an array');
  }
  // PR discussions are retained for their full lifetime. Formal reviews and
  // inline review threads are separate GitHub resources and are never pruned.
  return activeThreads.filter(thread => !thread.isPullRequest);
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

  // Linked evidence, the unique #492 snapshot, and ambiguous metadata are
  // never deleted. Protected rows count against the author's allowance.
  const validAuthor = row => typeof row.user?.login === 'string' && row.user.login.length > 0;
  const validTimestamp = row => Number.isFinite(Date.parse(row.created_at));
  for (const row of ordered) {
    const isPinnedSnapshot = pinMarkers.length > 0
      && pinMarkers.every(marker => String(row.body || '').includes(marker));
    if (!validAuthor(row) || !validTimestamp(row) || isPinnedSnapshot) {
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

  // Apply the per-author ceiling first, then enforce a hard global cap on
  // ordinary comments. Protected evidence may exceed the cap by design.
  for (const row of ordered) {
    if (protectedIds.has(row.id)) continue;
    const author = row.user.login;
    const retainedCount = retainedByAuthor.get(author) || 0;
    if (retainedCount < keepPerAuthor) {
      keep.add(row.id);
      retainedByAuthor.set(author, retainedCount + 1);
    }
  }

  const ordinaryLimit = Math.max(0, keepLatest - protectedIds.size);
  const ordinaryKept = ordered.filter(row => keep.has(row.id) && !protectedIds.has(row.id));
  for (const row of ordinaryKept.slice(ordinaryLimit)) keep.delete(row.id);

  return {
    keep,
    deleteCandidates: ordered.filter(row => !keep.has(row.id))
  };
}

async function main(environment = process.env) {
  const config = requireEnvironment(environment);
  const activeThreads = await listOpenIssues(config.apiUrl, config.token);
  const issuesForRetention = retentionTargets(activeThreads);
  // Scan every open issue and PR body for references, but only fetch/delete
  // ordinary conversation comments on issues. Active PR discussion is review
  // context and remains intact; closed threads are archives.
  const commentsByIssue = await mapInBatches(issuesForRetention, COMMENT_FETCH_CONCURRENCY,
    issue => listIssueComments(config.apiUrl, config.token, issue.number));
  const linkedCommentIds = linkedCommentIdsForBodies(activeThreads.map(thread => thread.body));
  const summaries = [];

  for (let index = 0; index < issuesForRetention.length; index += 1) {
    const issue = issuesForRetention[index];
    const comments = commentsByIssue[index];
    const retention = selectRetentionSet(comments, {
      keepLatest: config.keepLatest,
      keepPerAuthor: config.keepPerAuthor,
      keepIds: linkedCommentIds,
      // Only the actual pinned #492 status snapshot is marker-pinned.
      pinMarkers: issue.number === 492 ? PIN_MARKERS : []
    });
    const summary = {
      issue: issue.number,
      kind: issue.isPullRequest ? 'pull_request' : 'issue',
      totalComments: comments.length,
      retainedComments: retention.keep.size,
      eligibleForDeletion: retention.deleteCandidates.length
    };
    summaries.push(summary);
    if (!config.apply) continue;

    for (let offset = 0; offset < retention.deleteCandidates.length; offset += 5) {
      const batch = retention.deleteCandidates.slice(offset, offset + 5);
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
    activeThreads: activeThreads.length,
    issueThreads: issuesForRetention.length,
    pullRequestThreads: activeThreads.filter(issue => issue.isPullRequest).length,
    pullRequestCommentsPruned: false,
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
  PIN_MARKERS,
  requireEnvironment,
  normalizeActiveIssues,
  listOpenIssues,
  retentionTargets,
  referencedCommentIds,
  linkedCommentIdsForBodies,
  selectRetentionSet
};
