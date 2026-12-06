import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { classifyPullRequest, LEVELS, maxLevel } from './risk.mjs';

// Reviews are published with the workflow's GITHUB_TOKEN, so they belong to this account.
export const BOT_LOGIN = 'github-actions[bot]';
export const SEVERITIES = ['critical', 'high', 'medium', 'low'];
export const BLOCKING_SEVERITIES = new Set(['critical', 'high']);

const REVIEW_MARKER = '<!-- claude-review:v1 ';
const FINDING_MARKER = '<!-- claude-finding:';
const MAX_NEW_FINDINGS = 20;
const MAX_BODY_LENGTH = 60_000;

// Claude Code validates its structured output against this schema (--json-schema).
export const REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'risk', 'previous_findings', 'findings', 'limits'],
  properties: {
    summary: { type: 'string' },
    risk: {
      type: 'object',
      additionalProperties: false,
      required: ['level', 'reasons'],
      properties: {
        level: { type: 'string', enum: LEVELS },
        reasons: { type: 'array', items: { type: 'string' } },
      },
    },
    previous_findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'status', 'evidence'],
        properties: {
          id: { type: 'string' },
          status: { type: 'string', enum: ['fixed', 'open'] },
          evidence: { type: 'string' },
        },
      },
    },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['severity', 'path', 'line', 'side', 'title', 'body', 'verified'],
        properties: {
          severity: { type: 'string', enum: SEVERITIES },
          path: { type: 'string' },
          line: { type: 'integer' },
          side: { type: 'string', enum: ['LEFT', 'RIGHT'] },
          title: { type: 'string' },
          body: { type: 'string' },
          verified: { type: 'boolean' },
        },
      },
    },
    limits: { type: 'string' },
  },
};

const isSha = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const isFindingId = (value) => typeof value === 'string' && /^F[1-9][0-9]*$/.test(value);
const short = (sha) => sha.slice(0, 7);
const blocking = (finding) => BLOCKING_SEVERITIES.has(finding.severity);

// ---- Markers -------------------------------------------------------------------------------

export function encodeReviewMarker(data) {
  // Escaping < and > keeps any text inside the JSON from closing the HTML comment.
  const json = JSON.stringify(data).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');
  return `${REVIEW_MARKER}${json} -->`;
}

function isOpenFinding(finding) {
  return (
    isFindingId(finding?.id) &&
    SEVERITIES.includes(finding.severity) &&
    typeof finding.path === 'string' &&
    Number.isInteger(finding.line) &&
    typeof finding.title === 'string'
  );
}

/** Parses the machine-readable state at the start of a review summary; null if absent/invalid. */
export function parseReviewMarker(body) {
  if (typeof body !== 'string' || !body.startsWith(REVIEW_MARKER)) return null;
  const end = body.indexOf(' -->');
  if (end < 0) return null;
  let data;
  try {
    data = JSON.parse(body.slice(REVIEW_MARKER.length, end));
  } catch {
    return null;
  }
  if (data?.v !== 1 || !isSha(data.sha)) return null;
  if (data.status === 'failed') return data;
  if (data.status !== 'completed') return null;
  const valid =
    LEVELS.includes(data.risk) &&
    Number.isInteger(data.round) &&
    Number.isInteger(data.next) &&
    Array.isArray(data.open) &&
    data.open.every(isOpenFinding);
  return valid ? data : null;
}

export function isBotReview(review) {
  return review?.user?.login === BOT_LOGIN && review.user.type === 'Bot';
}

/** The latest review state published by the bot for exactly this head commit. */
export function latestReviewMarker(reviews, sha) {
  let latest = null;
  for (const review of reviews) {
    if (!isBotReview(review) || review.commit_id !== sha) continue;
    const marker = parseReviewMarker(review.body);
    if (marker?.sha === sha) latest = marker;
  }
  return latest;
}

export function findingCommentId(body) {
  if (typeof body !== 'string' || !body.startsWith(FINDING_MARKER)) return null;
  const id = body.slice(FINDING_MARKER.length, body.indexOf(' -->'));
  return isFindingId(id) ? id : null;
}

/** Earlier completed reviews determine open findings, the next finding ID and the round. */
export function reviewState(reviews) {
  const completed = reviews
    .filter(isBotReview)
    .map((review) => parseReviewMarker(review.body))
    .filter((marker) => marker?.status === 'completed');
  const last = completed.at(-1);
  return {
    open: last?.open ?? [],
    lastSha: last?.sha ?? null,
    nextId: Math.max(1, ...completed.map((marker) => marker.next)),
    round: completed.length + 1,
  };
}

// ---- Claude output -------------------------------------------------------------------------

/** Neutralizes hidden HTML comments and @mentions in model-written text, and bounds length. */
export function sanitizeText(value, limit) {
  const text = String(value ?? '')
    .replaceAll('<!--', '&lt;!--')
    .replace(/@(?=[A-Za-z0-9])/g, '@\u200b')
    .trim();
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function invalid(reason) {
  return { output: null, error: reason };
}

/** Validates Claude's structured output. Any structural problem is a review execution failure. */
export function normalizeReviewOutput(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    if (raw.trim() === '') return invalid('Claude returned no structured review output');
    try {
      data = JSON.parse(raw);
    } catch {
      return invalid('Claude returned output that is not valid JSON');
    }
  }
  if (!data || typeof data !== 'object') return invalid('Review output is not an object');
  if (!LEVELS.includes(data.risk?.level)) return invalid('Review output has no valid risk level');
  if (!Array.isArray(data.findings) || !Array.isArray(data.previous_findings)) {
    return invalid('Review output is missing findings');
  }

  const findings = [];
  for (const finding of data.findings) {
    const path = typeof finding?.path === 'string' ? finding.path.replace(/^\.\//, '') : '';
    const valid =
      SEVERITIES.includes(finding?.severity) &&
      path !== '' &&
      !path.startsWith('/') &&
      !path.split('/').includes('..') &&
      Number.isInteger(finding.line) &&
      finding.line > 0 &&
      typeof finding.title === 'string' &&
      finding.title.trim() !== '';
    if (!valid) return invalid('Review output contains a malformed finding');
    findings.push({
      severity: finding.severity,
      path,
      line: finding.line,
      side: finding.side === 'LEFT' ? 'LEFT' : 'RIGHT',
      title: sanitizeText(finding.title, 200),
      body: sanitizeText(finding.body, 2500),
      verified: finding.verified === true,
    });
  }
  // The cap only ever drops lower-severity findings: every blocking finding is kept.
  findings.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
  const limit = Math.max(MAX_NEW_FINDINGS, findings.filter(blocking).length);

  const verdicts = data.previous_findings
    .filter((verdict) => isFindingId(verdict?.id) && ['fixed', 'open'].includes(verdict.status))
    .map((verdict) => ({
      id: verdict.id,
      status: verdict.status,
      evidence: sanitizeText(verdict.evidence, 500),
    }));

  return {
    output: {
      summary: sanitizeText(data.summary, 3000),
      risk: {
        level: data.risk.level,
        reasons: (Array.isArray(data.risk.reasons) ? data.risk.reasons : [])
          .slice(0, 10)
          .map((reason) => sanitizeText(reason, 300)),
      },
      findings: findings.slice(0, limit),
      omitted: findings.length - Math.min(findings.length, limit),
      verdicts,
      limits: sanitizeText(data.limits, 1000),
    },
    error: null,
  };
}

// ---- Merging rounds ------------------------------------------------------------------------

const findingKey = (finding) => `${finding.path}\n${finding.title.toLowerCase().trim()}`;

/**
 * Applies Claude's verdicts to open findings and assigns IDs to new ones. A finding stays open
 * unless Claude reports it fixed. New findings that repeat an open finding are dropped.
 */
export function mergeFindings({ previousOpen, verdicts, findings, nextId }) {
  const verdictById = new Map(verdicts.map((verdict) => [verdict.id, verdict]));
  const fixed = [];
  const stillOpen = [];
  for (const finding of previousOpen) {
    const verdict = verdictById.get(finding.id);
    if (verdict?.status === 'fixed') fixed.push({ ...finding, evidence: verdict.evidence });
    else stillOpen.push(finding);
  }

  const seen = new Set(stillOpen.map(findingKey));
  const added = [];
  let next = nextId;
  for (const finding of findings) {
    const key = findingKey(finding);
    if (seen.has(key)) continue;
    seen.add(key);
    added.push({ ...finding, id: `F${next}` });
    next += 1;
  }
  return { fixed, stillOpen, added, next };
}

// ---- Diff anchors --------------------------------------------------------------------------

/** Lines that accept review comments, from the unified-diff patches GitHub returns per file. */
export function commentableLines(files) {
  const lines = new Map();
  for (const file of files) {
    const sides = { LEFT: new Set(), RIGHT: new Set() };
    lines.set(file.filename, sides);
    let oldLine = 0;
    let newLine = 0;
    for (const line of (file.patch ?? '').split('\n')) {
      const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (hunk) {
        oldLine = Number(hunk[1]);
        newLine = Number(hunk[2]);
      } else if (line.startsWith('+')) {
        sides.RIGHT.add(newLine++);
      } else if (line.startsWith('-')) {
        sides.LEFT.add(oldLine++);
      } else if (line.startsWith(' ')) {
        sides.RIGHT.add(newLine++);
        oldLine++;
      }
    }
  }
  return lines;
}

const isCommentable = (lines, finding) =>
  lines.get(finding.path)?.[finding.side].has(finding.line) ?? false;

// ---- Rendering -----------------------------------------------------------------------------

const cell = (text) => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ');
const location = (finding) => `\`${cell(finding.path)}:${finding.line}\``;

function acceptHint(id) {
  return (
    'Fix it and push, or an authorized human can comment ' +
    `\`/accept ${id} <justification>\` on the pull request.`
  );
}

export function renderFindingComment(finding) {
  const kind = blocking(finding) ? 'blocking' : 'non-blocking';
  const verification = finding.verified
    ? 'Confirmed by an independent review pass.'
    : 'Not independently verified.';
  return [
    `${FINDING_MARKER}${finding.id} -->`,
    `**${finding.id} · ${finding.severity} · ${kind}** — ${finding.title}`,
    '',
    finding.body,
    '',
    `_${verification} ${acceptHint(finding.id)}_`,
  ].join('\n');
}

function limitBody(marker, text) {
  const room = MAX_BODY_LENGTH - marker.length - 1;
  const body =
    text.length > room ? `${text.slice(0, room - 40)}\n\n…(truncated by publisher)` : text;
  return `${marker}\n${body}`;
}

function renderSummary({ sha, round, output, risk, effective, open, added, fixed, unanchored }) {
  const openBlocking = open.filter(blocking);
  const newIds = new Set(added.map((finding) => finding.id));
  const lines = [
    `## Claude review · round ${round} · \`${short(sha)}\``,
    '',
    `**Result:** ${openBlocking.length} blocking finding(s) open` +
      `${openBlocking.length ? ` (${openBlocking.map((f) => f.id).join(', ')})` : ''}` +
      ` · ${open.length - openBlocking.length} non-blocking · ${fixed.length} fixed this round`,
    `**Risk:** deterministic ${risk.level} · Claude signal ${output.risk.level} → ${effective}` +
      ' (the Approval gate status is authoritative)',
    '',
    output.summary,
  ];
  if (open.length) {
    lines.push('', '### Open findings', '', '| ID | Severity | Location | Finding | |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const finding of open) {
      const state = newIds.has(finding.id) ? 'new' : 'still open';
      const row = [finding.id, finding.severity, location(finding), cell(finding.title), state];
      lines.push(`| ${row.join(' | ')} |`);
    }
  }
  if (unanchored.length) {
    lines.push('', '### Findings outside the diff', '');
    for (const finding of unanchored) {
      lines.push(`#### ${finding.id} · ${finding.severity} — ${finding.title}`, location(finding));
      lines.push('', finding.body, '');
    }
  }
  if (fixed.length) {
    lines.push('', '### Verified fixed', '');
    for (const finding of fixed)
      lines.push(`- ${finding.id} — ${finding.title}: ${finding.evidence}`);
  }
  if (output.omitted) lines.push('', `${output.omitted} lower-severity finding(s) were omitted.`);
  if (output.risk.reasons.length) {
    lines.push('', '**Claude risk signal:**', '');
    for (const reason of output.risk.reasons) lines.push(`- ${reason}`);
  }
  if (output.limits) lines.push('', `**Limits:** ${output.limits}`);
  lines.push(
    '',
    '_Blocking means critical or high. Fix blocking findings and push to re-review, or an ' +
      'authorized human (write access, not the PR author) can comment ' +
      '`/accept F<n> <justification>` on the pull request. AI review is advisory; the Approval gate enforces ' +
      'approvals._',
  );
  return lines.join('\n');
}

/** Builds the review to publish: one summary with the state marker plus inline findings. */
export function buildReview({ sha, output, state, risk, files }) {
  const merged = mergeFindings({
    previousOpen: state.open,
    verdicts: output.verdicts,
    findings: output.findings,
    nextId: state.nextId,
  });
  const lines = commentableLines(files);
  const inline = merged.added.filter((finding) => isCommentable(lines, finding));
  const unanchored = merged.added.filter((finding) => !isCommentable(lines, finding));
  const open = [...merged.stillOpen, ...merged.added];
  const effective = maxLevel(risk.level, output.risk.level);
  const marker = encodeReviewMarker({
    v: 1,
    sha,
    status: 'completed',
    risk: output.risk.level,
    round: state.round,
    next: merged.next,
    open: open.map(({ id, severity, path, line, title }) => ({ id, severity, path, line, title })),
    fixed: merged.fixed.map((finding) => finding.id),
  });
  const summary = (anchoredOutside) =>
    limitBody(
      marker,
      renderSummary({
        sha,
        round: state.round,
        output,
        risk,
        effective,
        open,
        added: merged.added,
        fixed: merged.fixed,
        unanchored: anchoredOutside,
      }),
    );
  return {
    body: summary(unanchored),
    comments: inline.map((finding) => ({
      path: finding.path,
      line: finding.line,
      side: finding.side,
      body: renderFindingComment(finding),
    })),
    // Used if GitHub rejects an inline anchor: every new finding then goes in the summary.
    fallbackBody: summary(merged.added),
    fixed: merged.fixed,
    open,
  };
}

export function buildFailureReview({ sha, reason }) {
  const marker = encodeReviewMarker({ v: 1, sha, status: 'failed' });
  return limitBody(
    marker,
    [
      `## ⚠️ Claude review did not complete for \`${short(sha)}\``,
      '',
      `This is a review execution failure, not a code finding. Reason: ${sanitizeText(reason, 300)}`,
      '',
      'The Approval gate stays blocked until a review completes for this commit. Re-run the ' +
        '**Claude review** workflow from the Checks tab.',
    ].join('\n'),
  );
}

export function renderPromptContext({ pr, risk, state, diffs }) {
  const lines = [
    `Pull request: #${pr.number}`,
    `Base commit (BASE): ${pr.base.sha}`,
    `Head commit (HEAD): ${pr.head.sha}`,
    `Review round: ${state.round}`,
    `Last reviewed head (LAST): ${state.lastSha ?? 'none (first review)'}`,
    `Full change (BASE...HEAD): ${diffs.full}`,
    `Change since the last review (LAST..HEAD): ${
      diffs.sinceLast ??
      'not available (first review, or LAST left the history); review the full change'
    }`,
    `Deterministic risk: ${risk.level}`,
    ...risk.reasons.map(
      (r) => `- ${r.level}: ${r.reason}${r.paths.length ? ` (${r.paths.join(', ')})` : ''}`,
    ),
    '',
    'Previous open findings (report each in previous_findings):',
  ];
  if (state.open.length === 0) lines.push('- none');
  for (const finding of state.open) {
    lines.push(
      `- ${finding.id} [${finding.severity}] ${finding.path}:${finding.line} — ${finding.title}`,
    );
  }
  return lines.join('\n');
}

// ---- GitHub Actions entry points (run through actions/github-script) ------------------------

async function listFiles(github, repo, number) {
  return github.paginate(github.rest.pulls.listFiles, {
    ...repo,
    pull_number: number,
    per_page: 100,
  });
}

async function listReviews(github, repo, number) {
  return github.paginate(github.rest.pulls.listReviews, {
    ...repo,
    pull_number: number,
    per_page: 100,
  });
}

function gitDiff(range, cwd) {
  return execFileSync('git', ['diff', '--no-ext-diff', '--no-textconv', range, '--'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** Writes the diffs Claude reads, so the review session needs no shell. */
export function writeDiffs({ base, head, last, dir, cwd = process.cwd() }) {
  if (![base, head].every(isSha)) throw new Error('Pull request event has invalid commit SHAs');
  mkdirSync(dir, { recursive: true });
  const full = join(dir, 'pr.diff');
  writeFileSync(full, gitDiff(`${base}...${head}`, cwd));
  let sinceLast = null;
  if (isSha(last) && last !== head) {
    try {
      const diff = gitDiff(`${last}..${head}`, cwd);
      sinceLast = join(dir, 'since-last-review.diff');
      writeFileSync(sinceLast, diff);
    } catch {
      // LAST is unreachable after a force push; Claude reviews the full change instead.
    }
  }
  return { full, sinceLast };
}

/** Review job: gathers the deterministic risk, earlier findings and diffs for Claude. */
export async function prepareReview({
  github,
  context,
  dir = join(process.env.RUNNER_TEMP, 'claude-review'),
  cwd = process.cwd(),
}) {
  const pr = context.payload.pull_request;
  const files = await listFiles(github, context.repo, pr.number);
  const risk = classifyPullRequest(files, { complete: files.length === pr.changed_files });
  const state = reviewState(await listReviews(github, context.repo, pr.number));
  const diffs = writeDiffs({ base: pr.base.sha, head: pr.head.sha, last: state.lastSha, dir, cwd });
  return {
    dir,
    schema: JSON.stringify(REVIEW_SCHEMA),
    context: renderPromptContext({ pr, risk, state, diffs }),
  };
}

const RESOLVE_THREADS_QUERY = `query($owner: String!, $repo: String!, $number: Int!, $cursor: String) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes { id isResolved comments(first: 1) { nodes { databaseId } } }
      }
    }
  }
}`;

async function reviewThreadsByRootComment(github, repo, number) {
  const threads = new Map();
  let cursor = null;
  do {
    const result = await github.graphql(RESOLVE_THREADS_QUERY, { ...repo, number, cursor });
    const page = result.repository.pullRequest.reviewThreads;
    for (const thread of page.nodes) {
      const root = thread.comments.nodes[0]?.databaseId;
      if (root) threads.set(root, thread);
    }
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (cursor);
  return threads;
}

/** Resolves the threads of findings that Claude verified as fixed. */
async function resolveFixedThreads({ github, repo, number, fixed, core }) {
  if (fixed.length === 0) return;
  const comments = await github.paginate(github.rest.pulls.listReviewComments, {
    ...repo,
    pull_number: number,
    per_page: 100,
  });
  const roots = new Map();
  for (const comment of comments) {
    const id = findingCommentId(comment.body);
    if (id && !comment.in_reply_to_id && isBotReview(comment)) roots.set(id, comment.id);
  }
  const threads = await reviewThreadsByRootComment(github, repo, number);
  for (const finding of fixed) {
    const thread = threads.get(roots.get(finding.id));
    if (!thread || thread.isResolved) continue;
    try {
      await github.graphql(
        'mutation($id: ID!) { resolveReviewThread(input: { threadId: $id }) { thread { id } } }',
        { id: thread.id },
      );
    } catch (error) {
      core.warning(`Could not resolve the thread for ${finding.id}: ${error.message}`);
    }
  }
}

/**
 * Publish job: posts one review for the reviewed commit. An execution failure is published as
 * such (never as findings) and fails the job; a superseded commit is skipped.
 */
export async function publishReview({ github, context, core, jobResult, rawOutput }) {
  const repo = context.repo;
  const number = context.payload.pull_request.number;
  const sha = context.payload.pull_request.head.sha;
  const { data: pr } = await github.rest.pulls.get({ ...repo, pull_number: number });
  if (pr.state !== 'open' || pr.head.sha !== sha) {
    core.notice(`Skipped: ${short(sha)} is no longer the open pull request's head.`);
    return;
  }

  const { output, error } =
    jobResult === 'success'
      ? normalizeReviewOutput(rawOutput)
      : { output: null, error: `the review job ended with "${jobResult}"` };
  const create = (body, comments = []) =>
    github.rest.pulls.createReview({
      ...repo,
      pull_number: number,
      commit_id: sha,
      event: 'COMMENT',
      body,
      comments,
    });
  const fail = async (reason) => {
    await create(buildFailureReview({ sha, reason }));
    core.setFailed(`Claude review did not complete: ${reason}`);
  };
  if (!output) return fail(error);

  let review;
  try {
    const files = await listFiles(github, repo, number);
    const risk = classifyPullRequest(files, { complete: files.length === pr.changed_files });
    const state = reviewState(await listReviews(github, repo, number));
    review = buildReview({ sha, output, state, risk, files });
    try {
      await create(review.body, review.comments);
    } catch (createError) {
      if (createError.status !== 422 || review.comments.length === 0) throw createError;
      core.warning('GitHub rejected an inline anchor; publishing every finding in the summary.');
      await create(review.fallbackBody);
    }
  } catch (publishError) {
    return fail(`publishing the review failed: ${publishError.message}`);
  }
  try {
    await resolveFixedThreads({ github, repo, number, fixed: review.fixed, core });
  } catch (resolveError) {
    // The published review already records the fixed findings; threads are a convenience.
    core.warning(`Could not resolve fixed finding threads: ${resolveError.message}`);
  }

  const openBlocking = review.open.filter(blocking).length;
  core.notice(
    `Review published for ${short(sha)}: ${openBlocking} blocking and ` +
      `${review.open.length - openBlocking} non-blocking finding(s) open, ` +
      `${review.fixed.length} fixed.`,
  );
}
