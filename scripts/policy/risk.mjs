import { matchesGlob } from 'node:path';

export const LEVELS = ['LOW', 'MEDIUM', 'HIGH'];

export function maxLevel(...levels) {
  return levels.reduce((highest, level) =>
    LEVELS.indexOf(level) > LEVELS.indexOf(highest) ? level : highest,
  );
}

// A file takes the highest level of every rule it matches; a file that matches no rule is
// MEDIUM. A pull request takes the highest level of its files. Keep HIGH paths in
// .github/CODEOWNERS in sync: a test enforces it.
export const RULES = [
  {
    level: 'HIGH',
    reason: 'CI, review or merge policy',
    paths: ['.github/**', 'scripts/ci.mjs', 'scripts/policy/**'],
  },
  {
    level: 'HIGH',
    reason: 'AI agent or review instructions',
    paths: ['**/AGENTS.md', '**/CLAUDE.md', '.claude/**', '.agents/**', '.codex/**'],
  },
  {
    level: 'HIGH',
    reason: 'Package scripts run by CI, or dependency security overrides',
    paths: ['package.json', 'apps/*/package.json', 'pnpm-workspace.yaml'],
  },
  {
    level: 'HIGH',
    reason: 'Database migration or remote storage provisioning',
    paths: ['apps/api/migrations/**', 'apps/api/scripts/**'],
  },
  {
    level: 'HIGH',
    reason: 'Deployment infrastructure configuration',
    paths: ['apps/*/cloudflare.config.ts'],
  },
  {
    level: 'HIGH',
    reason: 'Authentication or list credential handling',
    paths: ['apps/api/src/credentials.ts', 'apps/web/src/todos/todo-api.ts'],
  },
  {
    level: 'HIGH',
    reason: 'Authorization, list isolation or stored data',
    paths: ['apps/api/src/lists.ts', 'apps/api/src/storage.ts'],
  },
  {
    level: 'HIGH',
    reason: 'Web-to-API routing boundary',
    paths: ['apps/web/src/worker.ts'],
  },
  {
    level: 'MEDIUM',
    reason: 'Application code or served asset',
    paths: ['apps/*/src/**', 'apps/*/public/**'],
  },
  { level: 'LOW', reason: 'Documentation', paths: ['docs/**', '**/*.md'] },
];

// Change types: deleting or moving these files can break a contract even where editing is MEDIUM.
export const REMOVAL_RULES = [
  {
    level: 'HIGH',
    reason: 'Removes or moves an API module (possible breaking contract)',
    paths: ['apps/api/src/**'],
  },
];

const DEFAULT_REASON = 'Unclassified change (default)';
const MAX_LISTED_PATHS = 10;

function matching(rules, path) {
  return rules.filter((rule) => rule.paths.some((glob) => matchesGlob(path, glob)));
}

/** Classifies one path, returning its level and the reasons at that level. */
export function classifyPath(path) {
  const rules = matching(RULES, path);
  if (rules.length === 0) return { level: 'MEDIUM', reasons: [DEFAULT_REASON] };
  const level = maxLevel(...rules.map((rule) => rule.level));
  return { level, reasons: rules.filter((rule) => rule.level === level).map((r) => r.reason) };
}

/**
 * Deterministic risk for a pull request's changed files, as returned by GitHub's
 * "list pull request files" API ({ filename, status, previous_filename }).
 */
export function classifyPullRequest(files, { complete = true } = {}) {
  const reasons = new Map();
  const add = (level, reason, path) => {
    const entry = reasons.get(reason) ?? { level, reason, paths: [] };
    if (path && entry.paths.length < MAX_LISTED_PATHS && !entry.paths.includes(path)) {
      entry.paths.push(path);
    }
    reasons.set(reason, entry);
  };

  // Missing data never lowers risk.
  if (!complete) add('HIGH', 'Changed-file list is incomplete');
  if (files.length === 0) add('MEDIUM', 'No changed files reported');

  for (const file of files) {
    // A rename is classified under both names, so moving a file cannot hide it.
    for (const path of [file.filename, file.previous_filename].filter(Boolean)) {
      const { level, reasons: pathReasons } = classifyPath(path);
      for (const reason of pathReasons) add(level, reason, path);
      if (file.status === 'removed' || file.status === 'renamed') {
        for (const rule of matching(REMOVAL_RULES, path)) add(rule.level, rule.reason, path);
      }
    }
  }

  const entries = [...reasons.values()].sort(
    (a, b) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level),
  );
  return { level: maxLevel('LOW', ...entries.map((entry) => entry.level)), reasons: entries };
}

/** The CODEOWNERS pattern that covers a rule glob. */
export function codeownersPattern(glob) {
  if (glob.startsWith('**/')) return glob.slice(3);
  if (glob.endsWith('/**')) return `/${glob.slice(0, -2)}`;
  return `/${glob}`;
}
