import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import config from '../cloudflare.config.ts';

type Run = (args: string[]) => string;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function database(value: unknown): { name: string; uuid: string } {
  if (
    !value ||
    typeof value !== 'object' ||
    !('name' in value) ||
    !('uuid' in value) ||
    typeof value.name !== 'string' ||
    typeof value.uuid !== 'string' ||
    !uuid.test(value.uuid)
  ) {
    throw new Error('Invalid D1 database response.');
  }
  return { name: value.name, uuid: value.uuid };
}

// cf prints the API result, without its response envelope.
export function prepareStorage(run: Run): string {
  const name = config.worker.env.TODOS.name;
  if (!name) throw new Error('A D1 database name must be configured.');
  const listed: unknown = JSON.parse(run(['d1', 'list', '--name', name, '--per-page', '100']));
  if (!Array.isArray(listed)) throw new Error('Invalid D1 database list.');
  const matches = listed.map(database).filter((entry) => entry.name === name);
  if (matches.length > 1) throw new Error('Ambiguous D1 database name.');
  const selected = matches[0] ?? database(JSON.parse(run(['d1', 'create', '--name', name])));
  if (selected.name !== name) throw new Error('D1 database name does not match configuration.');
  const migrations: unknown = JSON.parse(
    run(['d1', 'migrations', 'apply', selected.uuid, '--dir', 'migrations']),
  );
  if (!Array.isArray(migrations) || migrations.some((entry) => entry?.status !== '✅')) {
    throw new Error('D1 migrations did not complete successfully.');
  }
  return selected.uuid;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.GITHUB_ENV)
    throw new Error('GITHUB_ENV is required to pass the database ID to the build.');
  const id = prepareStorage((args) => {
    const result = spawnSync('pnpm', ['exec', 'cf', ...args], {
      cwd: new URL('..', import.meta.url),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`cf ${args.slice(0, 2).join(' ')} failed.`);
    return result.stdout;
  });
  appendFileSync(process.env.GITHUB_ENV, `TODO_DATABASE_ID=${id}\n`);
}
