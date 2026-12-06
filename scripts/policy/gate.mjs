import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BLOCKING_SEVERITIES,
  isBotReview,
  latestReviewMarker,
  parseReviewMarker,
} from './review.mjs';
import { classifyPullRequest, maxLevel } from './risk.mjs';

export const STATUS_CONTEXT = 'Approval gate';
export const REQUIREMENTS = {
  LOW: { approvals: 0, codeowner: false },
  MEDIUM: { approvals: 1, codeowner: false },
  HIGH: { approvals: 2, codeowner: true },
};
const DECISIVE_STATES = new Set(['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED']);
const MIN_JUSTIFICATION = 10;

const lower = (login) => String(login ?? '').toLowerCase();
const short = (sha) => sha.slice(0, 7);
const isHuman = (item) => item?.user?.type === 'User';

/** Users listed as owners in CODEOWNERS. Team and email owners are not resolved. */
export function codeownerLogins(text) {
  const logins = new Set();
  for (const line of text.split('\n')) {
    const [, ...owners] = line.split('#')[0].trim().split(/\s+/);
    for (const owner of owners) {
      if (owner.startsWith('@') && !owner.includes('/')) logins.add(lower(owner.slice(1)));
    }
  }
  return logins;
}

/** When each finding was first published, from the bot's completed reviews. */
export function findingsPublishedAt(reviews) {
  const published = new Map();
  for (const review of reviews) {
    const marker = isBotReview(review) ? parseReviewMarker(review.body) : null;
    if (marker?.status !== 'completed') continue;
    for (const { id } of marker.open) {
      if (!published.has(id)) published.set(id, Date.parse(review.submitted_at));
    }
  }
  return published;
}

/**
 * Valid `/accept F<n> <justification>` PR comments: written, or last edited, after the finding
 * was published, by a human with write access who is not the PR author, with a justification
 * of at least ten characters.
 */
export function findingAcceptances(comments, { author, authorized, publishedAt }) {
  const accepted = new Map();
  for (const comment of comments) {
    const login = lower(comment.user?.login);
    if (!isHuman(comment) || login === author || !authorized.has(login)) continue;
    const [command, id, ...words] = String(comment.body ?? '')
      .trim()
      .split(/\s+/);
    const justification = words.join(' ');
    if (command !== '/accept' || !publishedAt.has(id)) continue;
    const written = Date.parse(comment.updated_at ?? comment.created_at);
    if (!(written >= publishedAt.get(id))) continue;
    if (justification.length < MIN_JUSTIFICATION || accepted.has(id)) continue;
    accepted.set(id, { id, login, justification, url: comment.html_url });
  }
  return accepted;
}

/** Human approvals of the head commit that count, and outstanding change requests. */
export function humanReviews(reviews, { author, headSha, headCommitAuthor, authorized }) {
  const latest = new Map();
  for (const review of reviews) {
    if (isHuman(review) && DECISIVE_STATES.has(review.state)) {
      latest.set(lower(review.user.login), review);
    }
  }
  const approvers = [];
  const changesRequested = [];
  for (const [login, review] of latest) {
    if (!authorized.has(login)) continue;
    if (review.state === 'CHANGES_REQUESTED') changesRequested.push(login);
    const independent = login !== author && login !== headCommitAuthor;
    if (review.state === 'APPROVED' && review.commit_id === headSha && independent) {
      approvers.push(login);
    }
  }
  return { approvers, changesRequested };
}

function truncate(text, limit = 140) {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/**
 * Decides the Approval gate status for a pull request's head commit. Missing or invalid review
 * data never passes; Claude's risk signal can raise but never lower the deterministic level.
 */
export function evaluateGate({
  pr,
  risk,
  reviews,
  comments,
  authorized,
  codeowners,
  headCommitAuthor,
}) {
  const author = lower(pr.author);
  const sha7 = short(pr.headSha);
  const marker = latestReviewMarker(reviews, pr.headSha);
  const completed = marker?.status === 'completed' ? marker : null;
  const level = maxLevel(risk.level, completed?.risk ?? 'LOW');
  const required = REQUIREMENTS[level];

  const publishedAt = findingsPublishedAt(reviews);
  const accepted = findingAcceptances(comments, { author, authorized, publishedAt });
  const blocking = (completed?.open ?? []).filter((f) => BLOCKING_SEVERITIES.has(f.severity));
  const unresolved = blocking.filter((finding) => !accepted.has(finding.id));
  const { approvers, changesRequested } = humanReviews(reviews, {
    author,
    headSha: pr.headSha,
    headCommitAuthor: lower(headCommitAuthor),
    authorized,
  });
  const codeownerApproved = approvers.some((login) => codeowners.has(login));

  const problems = [];
  if (unresolved.length) {
    problems.push(
      `${unresolved.length} blocking finding(s) open (${unresolved.map((f) => f.id).join(', ')})`,
    );
  }
  if (approvers.length < required.approvals) {
    problems.push(`needs ${required.approvals} approval(s) of ${sha7}, has ${approvers.length}`);
  }
  if (required.codeowner && !codeownerApproved) problems.push('needs a CODEOWNER approval');
  for (const login of changesRequested) problems.push(`changes requested by ${login}`);

  let state;
  let description;
  if (pr.draft) {
    state = 'pending';
    description = 'Draft: evaluated when marked ready for review';
  } else if (pr.fork) {
    state = 'failure';
    description = 'Fork PRs get no Claude review; a maintainer must push the branch to this repo';
  } else if (!marker) {
    state = 'pending';
    description = `${level}: waiting for the Claude review of ${sha7}`;
  } else if (!completed) {
    state = 'failure';
    description = `Claude review failed to run for ${sha7} (not a code finding); re-run it`;
  } else if (problems.length) {
    state = 'failure';
    description = `${level}: ${problems.join('; ')}`;
  } else {
    state = 'success';
    description = `${level}: ${approvers.length} approval(s), no open blocking findings`;
  }

  return {
    state,
    description: truncate(description),
    level,
    deterministic: risk,
    claudeRisk: completed?.risk ?? null,
    required,
    approvers,
    codeownerApproved,
    changesRequested,
    blocking,
    accepted: [...accepted.values()].filter((a) => blocking.some((f) => f.id === a.id)),
    problems,
  };
}

// ---- GitHub Actions entry point (run through actions/github-script) ------------------------

async function pullRequestNumbers(github, context) {
  const payload = context.payload;
  if (payload.pull_request) return [payload.pull_request.number];
  if (payload.issue?.pull_request) return [payload.issue.number];
  if (payload.workflow_run) {
    const numbers = (payload.workflow_run.pull_requests ?? []).map((pr) => pr.number);
    if (numbers.length) return numbers;
    const { data } = await github.rest.repos.listPullRequestsAssociatedWithCommit({
      ...context.repo,
      commit_sha: payload.workflow_run.head_sha,
    });
    return data.filter((pr) => pr.state === 'open').map((pr) => pr.number);
  }
  return [];
}

async function writeAccess(github, repo, logins) {
  const authorized = new Set();
  for (const login of logins) {
    try {
      const { data } = await github.rest.repos.getCollaboratorPermissionLevel({
        ...repo,
        username: login,
      });
      if (data.permission === 'admin' || data.permission === 'write') authorized.add(login);
    } catch {
      // Unknown permission is not authorization.
    }
  }
  return authorized;
}

function readCodeowners(workspace) {
  try {
    return codeownerLogins(readFileSync(join(workspace, '.github', 'CODEOWNERS'), 'utf8'));
  } catch {
    return new Set();
  }
}

async function summarize(core, number, result) {
  const rows = [
    ['Status', `${result.state}: ${result.description}`],
    [
      'Risk',
      `${result.level} (deterministic ${result.deterministic.level}, Claude ${result.claudeRisk ?? 'n/a'})`,
    ],
    [
      'Required',
      `${result.required.approvals} approval(s)${result.required.codeowner ? ' incl. a CODEOWNER' : ''}`,
    ],
    ['Counted approvals', result.approvers.join(', ') || 'none'],
    ['Blocking findings', result.blocking.map((f) => f.id).join(', ') || 'none'],
    ['Accepted', result.accepted.map((a) => `${a.id} by ${a.login}`).join(', ') || 'none'],
  ];
  const reasons = result.deterministic.reasons.map(
    (r) => `- ${r.level}: ${r.reason}${r.paths.length ? ` — ${r.paths.join(', ')}` : ''}`,
  );
  await core.summary
    .addHeading(`Approval gate · PR #${number}`, 2)
    .addTable([
      [
        { data: 'Check', header: true },
        { data: 'Result', header: true },
      ],
      ...rows,
    ])
    .addRaw(`\n\n**Deterministic risk reasons**\n\n${reasons.join('\n')}\n`)
    .write();
}

async function evaluatePullRequest({ github, context, core, number }) {
  const repo = context.repo;
  const { data: pr } = await github.rest.pulls.get({ ...repo, pull_number: number });
  if (pr.state !== 'open' || pr.base.ref !== context.payload.repository.default_branch) return;

  const sha = pr.head.sha;
  const targetUrl = `${context.serverUrl}/${repo.owner}/${repo.repo}/actions/runs/${context.runId}`;
  const setStatus = (state, description) =>
    github.rest.repos.createCommitStatus({
      ...repo,
      sha,
      state,
      context: STATUS_CONTEXT,
      description,
      target_url: targetUrl,
    });

  // A pending status first means a crash below can never leave an earlier success standing.
  await setStatus('pending', 'Evaluating approval policy');
  try {
    const list = (method, params) => github.paginate(method, { ...repo, ...params, per_page: 100 });
    // Acceptances are PR conversation comments; review threads are not read.
    const [files, reviews, comments, commit] = await Promise.all([
      list(github.rest.pulls.listFiles, { pull_number: number }),
      list(github.rest.pulls.listReviews, { pull_number: number }),
      list(github.rest.issues.listComments, { issue_number: number }),
      github.rest.repos.getCommit({ ...repo, ref: sha }),
    ]);
    const candidates = new Set(
      [...reviews, ...comments].filter(isHuman).map((item) => lower(item.user.login)),
    );
    const result = evaluateGate({
      pr: {
        number,
        draft: pr.draft,
        fork: pr.head.repo?.full_name !== pr.base.repo.full_name,
        author: pr.user.login,
        headSha: sha,
      },
      risk: classifyPullRequest(files, { complete: files.length === pr.changed_files }),
      reviews,
      comments,
      authorized: await writeAccess(github, repo, candidates),
      codeowners: readCodeowners(process.env.GITHUB_WORKSPACE),
      headCommitAuthor: commit.data.author?.login ?? null,
    });
    await setStatus(result.state, result.description);
    await summarize(core, number, result);
    core.info(`PR #${number} ${short(sha)}: ${result.state} — ${result.description}`);
  } catch (error) {
    await setStatus('error', 'Approval gate evaluation failed; re-run the Approval gate').catch(
      () => {},
    );
    throw error;
  }
}

/** Evaluates every open pull request into the default branch that the event refers to. */
export async function runGate({ github, context, core }) {
  const numbers = await pullRequestNumbers(github, context);
  if (numbers.length === 0) core.notice('No open pull request found for this event.');
  for (const number of numbers) await evaluatePullRequest({ github, context, core, number });
}
