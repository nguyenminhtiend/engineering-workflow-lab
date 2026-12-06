import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { changedApps, requireSuccess, selectApps, validateApps } from './ci.mjs';

test('selects apps only by their folders', () => {
  assert.deepEqual(selectApps(['apps/api/src/lists.ts']), ['api']);
  assert.deepEqual(selectApps(['apps/web/src/App.tsx']), ['web']);
  assert.deepEqual(selectApps(['apps/api/src/index.ts', 'apps/web/src/worker.ts']), ['web', 'api']);
  assert.deepEqual(selectApps(['apps/api/src/index.ts', 'pnpm-lock.yaml']), ['api']);
  assert.deepEqual(selectApps(['apps/web/src/App.tsx', 'tokens/semantic.tokens.json']), ['web']);
  assert.deepEqual(selectApps([]), []);
});

test('paths outside the two app folders do not select an app', () => {
  for (const path of [
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    '.node-version',
    'biome.json',
    '.github/workflows/ci.yml',
    'scripts/ci.mjs',
    'scripts/design-tokens.mjs',
    'tokens/semantic.tokens.json',
    'README.md',
    'docs/development-workflow.md',
    'packages/shared/index.ts',
    'apps/apiary/index.ts',
    'apps/website/index.ts',
  ]) {
    assert.deepEqual(selectApps([path]), [], path);
  }
});

test('manual runs and new branches validate both apps; invalid events fail', () => {
  assert.deepEqual(changedApps('workflow_dispatch', {}), ['web', 'api']);
  assert.deepEqual(changedApps('push', { before: '0'.repeat(40), after: 'a'.repeat(40) }), [
    'web',
    'api',
  ]);
  assert.throws(() => changedApps('push', { before: 'invalid', after: 'a'.repeat(40) }));
  assert.throws(() => changedApps('unknown', {}));
});

test('Git comparisons cover PR history, multi-commit pushes, moves and deletions', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'lab-ci-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const write = (path, contents = path) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), contents);
  };
  const commit = () => {
    git('add', '.');
    git('commit', '--quiet', '-m', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  const push = (before, after) => changedApps('push', { before, after }, cwd);
  const pr = (base, head) =>
    changedApps(
      'pull_request',
      { pull_request: { base: { sha: base }, head: { sha: head } } },
      cwd,
    );

  git('init', '--quiet');
  git('config', 'user.name', 'CI Test');
  git('config', 'user.email', 'ci@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  write('README.md');
  const base = commit();
  write('apps/api/source.ts');
  const api = commit();
  write('docs/guide.md');
  const docs = commit();
  assert.deepEqual(push(base, docs), ['api']);
  assert.deepEqual(push(api, docs), []);

  // A target-branch-only web change must not appear in the PR's three-dot diff.
  git('checkout', '--quiet', '--detach', base);
  write('apps/web/target.ts');
  const target = commit();
  assert.deepEqual(pr(target, docs), ['api']);
  git('checkout', '--quiet', '--detach', docs);

  mkdirSync(join(cwd, 'apps/web'), { recursive: true });
  renameSync(join(cwd, 'apps/api/source.ts'), join(cwd, 'apps/web/source.ts'));
  const moved = commit();
  assert.deepEqual(push(docs, moved), ['web', 'api']);
  rmSync(join(cwd, 'apps/web/source.ts'));
  const deleted = commit();
  assert.deepEqual(push(moved, deleted), ['web']);

  // Local Git comparison has no GitHub path-filter 300-file limit.
  for (let index = 0; index < 305; index++) write(`docs/${index}.md`);
  write('apps/api/last.ts');
  const manyFiles = commit();
  assert.deepEqual(push(deleted, manyFiles), ['api']);
  assert.deepEqual(push('f'.repeat(40), manyFiles), ['web', 'api']);
});

test('runs typecheck, tests and build only for selected apps', () => {
  for (const apps of [[], ['api'], ['web'], ['web', 'api']]) {
    const calls = [];
    validateApps(apps, (...args) => calls.push(args));
    assert.deepEqual(
      calls,
      apps.flatMap((app) =>
        ['typecheck', 'test', 'build'].map((command) => [
          'pnpm',
          ['--dir', `apps/${app}`, command],
          { stdio: 'inherit' },
        ]),
      ),
    );
  }
});

test('app validation rejects invalid selections and propagates command failures', () => {
  const unexpected = () => assert.fail('must not execute an invalid selection');
  for (const apps of [null, 'api', ['unknown'], ['web', 'unknown']]) {
    assert.throws(() => validateApps(apps, unexpected), /Invalid app selection/);
  }
  for (const failedCommand of ['typecheck', 'test', 'build']) {
    const failure = new Error(`${failedCommand} failed`);
    const calls = [];
    assert.throws(
      () =>
        validateApps(['api'], (_file, args) => {
          calls.push(args.at(-1));
          if (args.at(-1) === failedCommand) throw failure;
        }),
      (error) => error === failure,
    );
    assert.equal(calls.at(-1), failedCommand);
  }
});

function jobResults() {
  return {
    validation: { result: 'success' },
    secrets: { result: 'success' },
    'static-analysis': { result: 'success' },
  };
}

test('required gate rejects failed, canceled, skipped or missing jobs', () => {
  assert.doesNotThrow(() => requireSuccess(jobResults()));
  for (const job of Object.keys(jobResults())) {
    for (const result of ['failure', 'cancelled', 'skipped', undefined]) {
      const needs = jobResults();
      needs[job].result = result;
      assert.throws(() => requireSuccess(needs), undefined, `${job}: ${result}`);
    }
    const missing = jobResults();
    delete missing[job];
    assert.throws(() => requireSuccess(missing));
  }
  assert.throws(() => requireSuccess({}));
});
