import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const allApps = ['web', 'api'];

export function selectApps(paths) {
  return allApps.filter((app) => paths.some((path) => path.startsWith(`apps/${app}/`)));
}

export function changedApps(eventName, event, cwd = process.cwd()) {
  if (eventName === 'workflow_dispatch') return [...allApps];

  let base;
  let head;
  let separator;
  if (eventName === 'pull_request') {
    base = event.pull_request.base.sha;
    head = event.pull_request.head.sha;
    separator = '...';
  } else if (eventName === 'push') {
    base = event.before;
    head = event.after;
    separator = '..';
  } else {
    throw new Error(`Unsupported CI event: ${eventName}`);
  }

  if (![base, head].every((sha) => typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha))) {
    throw new Error('CI event is missing valid commit SHAs');
  }
  if (/^0+$/.test(base)) return [...allApps];

  let paths;
  try {
    // Disable rename detection so both the old and new app are validated after a move.
    paths = execFileSync(
      'git',
      ['diff', '--name-only', '--no-renames', '-z', `${base}${separator}${head}`, '--'],
      { cwd, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] },
    );
  } catch {
    // A force-pushed or unavailable base must never silently skip app validation.
    return [...allApps];
  }
  return selectApps(paths.split('\0').filter(Boolean));
}

export function validateApps(apps, run = execFileSync) {
  if (!Array.isArray(apps) || apps.some((app) => !allApps.includes(app))) {
    throw new Error('Invalid app selection');
  }
  for (const app of apps) {
    for (const command of ['typecheck', 'test', 'build']) {
      run('pnpm', ['--dir', `apps/${app}`, command], { stdio: 'inherit' });
    }
  }
}

export function requireSuccess(needs) {
  for (const job of ['validation', 'secrets', 'static-analysis']) {
    if (needs[job]?.result !== 'success') {
      throw new Error(`${job}: expected success, received ${needs[job]?.result}`);
    }
  }
}

if (import.meta.main) {
  if (process.argv[2] === 'validate-apps') {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const apps = changedApps(process.env.GITHUB_EVENT_NAME, event);
    console.log(`Selected apps: ${apps.join(', ') || 'none'}`);
    validateApps(apps);
  } else if (process.argv[2] === 'required') {
    requireSuccess(JSON.parse(process.env.NEEDS));
  } else {
    throw new Error('Expected validate-apps or required command');
  }
}
