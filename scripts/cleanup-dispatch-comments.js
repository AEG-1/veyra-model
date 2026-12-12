'use strict';

const REPOSITORY = 'AEG-1/veyra-model';
const DISPATCH_ISSUE_NUMBER = 492;
const PIN_MARKERS = ['<!-- veyra-dispatch-keep -->', '<!-- keep -->'];

function positiveInteger(value, fallback, label, maximum) {
  const parsed = value == null || value === '' ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new TypeError(label + ' must be an integer in [1,' + maximum + ']');
  }
  return parsed;
}
function requireEnvironment(environment = process.env) {
  if (environment.GITHUB_REPOSITORY !== REPOSITORY) {
    throw new Error('dispatch retention is restricted to ' + REPOSITORY);
  }
  const token = environment.GITHUB_TOKEN || environment.GH_TOKEN;
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('GITHUB_TOKEN is required');
  }
  return {
    token,
    apiUrl: String(environment.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, ''),
    keepLatest: positiveInteger(environment.VEYRA_DISPATCH_KEEP_LATEST, 12, 'VEYRA_DISPATCH_KEEP_LATEST', 100),
    recentHours: positiveInteger(environment.VEYRA_DISPATCH_RECENT_HOURS, 24, 'VEYRA_DISPATCH_RECENT_HOURS', 24 * 30),
    apply: environment.VEYRA_DISPATCH_CLEANUP === 'apply'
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
async function listDispatchComments(apiUrl, token) {
  const comments = [];
  for (let page = 1; page <= 100; page += 1) {
    const url = apiUrl + '/repos/' + REPOSITORY + '/issues/' + DISPATCH_ISSUE_NUMBER
      + '/comments?per_page=100&page=' + page;
    const rows = await githubRequest(url, token);
    if (!Array.isArray(rows)) throw new TypeError('GitHub issue comments response must be an array');
    comments.push(...rows);
    if (rows.length < 100) return comments;
  }
  throw new RangeError('dispatch comment pagination exceeded 100 pages; refusing partial cleanup');
}
function selectRetentionSet(comments, { keepLatest, recentHours, now = Date.now() }) {
  const ordered = comments.slice().sort((a, b) =>
    Date.parse(b.created_at) - Date.parse(a.created_at) || Number(b.id) - Number(a.id));
  const keep = new Set(ordered.slice(0, keepLatest).map(row => row.id));
  const newestByAuthor = new Map();
  const recentAfter = now - recentHours * 60 * 60 * 1000;
  for (const row of ordered) {
    const author = row.user?.login;
    if (!author) {
      keep.add(row.id);
      continue;
    }
    if (!newestByAuthor.has(author)) newestByAuthor.set(author, row.id);
    if (Date.parse(row.created_at) >= recentAfter) keep.add(row.id);
    if (PIN_MARKERS.some(marker => String(row.body || '').includes(marker))) keep.add(row.id);
  }
  for (const id of newestByAuthor.values()) keep.add(id);
  return {
    keep,
    deleteCandidates: ordered.filter(row => !keep.has(row.id))
  };
}
async function main(environment = process.env) {
  const config = requireEnvironment(environment);
  const comments = await listDispatchComments(config.apiUrl, config.token);
  const retention = selectRetentionSet(comments, config);
  const mode = config.apply ? 'apply' : 'dry_run';
  process.stdout.write(JSON.stringify({
    repository: REPOSITORY,
    issue: DISPATCH_ISSUE_NUMBER,
    mode,
    totalComments: comments.length,
    retainedComments: retention.keep.size,
    eligibleForDeletion: retention.deleteCandidates.length,
    keepLatest: config.keepLatest,
    recentHours: config.recentHours
  }) + '\n');
  if (!config.apply) return;
  for (const comment of retention.deleteCandidates) {
    const url = config.apiUrl + '/repos/' + REPOSITORY + '/issues/comments/' + comment.id;
    await githubRequest(url, config.token, { method: 'DELETE' });
  }
  process.stdout.write(JSON.stringify({
    deletedComments: retention.deleteCandidates.length,
    issue: DISPATCH_ISSUE_NUMBER
  }) + '\n');
}

if (require.main === module) {
  main().catch(error => {
    process.stderr.write(String(error?.message || error) + '\n');
    process.exitCode = 1;
  });
}
module.exports = {
  DISPATCH_ISSUE_NUMBER,
  REPOSITORY,
  PIN_MARKERS,
  requireEnvironment,
  selectRetentionSet
};
