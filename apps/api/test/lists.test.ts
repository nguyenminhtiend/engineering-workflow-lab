import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Miniflare, type MiniflareOptions } from 'miniflare';
import { build } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../src/index';

type List = { id: string; credential: string; tasks: Task[] };
type Task = { id: string; title: string; completed: boolean };

const schema = await readFile(new URL('../migrations/0001_todos.sql', import.meta.url), 'utf8');
const options: MiniflareOptions = {
  enableDevRegistry: false,
  workers: [
    {
      config: {
        name: 'todo-api-test',
        compatibilityDate: '2026-11-16',
        env: { TODOS: { type: 'd1', name: 'engineering-workflow-lab-todos' } },
        manifest: {
          mainModule: 'index.js',
          modules: {
            'index.js': {
              type: 'esm',
              contents: 'export default { fetch() { return new Response("ok"); } }',
            },
          },
        },
      },
    },
  ],
};

function migrate(db: D1Database) {
  return db.batch(
    schema
      .split(';')
      .map((sql) => sql.trim())
      .filter(Boolean)
      .map((sql) => db.prepare(sql)),
  );
}

describe('persistent todo API', () => {
  let runtime: Miniflare;
  let db: Env['TODOS'];

  beforeAll(async () => {
    runtime = new Miniflare(options);
    db = await runtime.getD1Database('TODOS');
    await migrate(db);
  });
  afterAll(async () => {
    await runtime?.dispose();
  });
  beforeEach(async () => {
    await db.batch([db.prepare('DELETE FROM tasks'), db.prepare('DELETE FROM lists')]);
  });

  function request(path: string, method = 'GET', list?: List, body?: unknown) {
    return app.request(
      path,
      {
        method,
        headers: {
          ...(list && { Authorization: `Bearer ${list.credential}` }),
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      { TODOS: db },
    );
  }
  async function createList(): Promise<List> {
    const response = await request('/api/lists', 'POST');
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    return response.json();
  }
  async function createTask(list: List, title = 'A task'): Promise<Task> {
    const response = await request(`/api/lists/${list.id}/tasks`, 'POST', list, { title });
    expect(response.status).toBe(201);
    return ((await response.json()) as { task: Task }).task;
  }
  async function tasks(list: List): Promise<Task[]> {
    const response = await request(`/api/lists/${list.id}/tasks`, 'GET', list);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    return ((await response.json()) as { tasks: Task[] }).tasks;
  }
  async function error(response: Response, status: number, code: string) {
    expect(response.status).toBe(status);
    expect(response.headers.get('content-type')).toMatch(/application\/json/);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ error: { code, message: expect.any(String) } });
  }

  it('creates separate empty lists and stores only the credential hash', async () => {
    const first = await createList();
    const second = await createList();
    expect(first.tasks).toEqual([]);
    expect(first.credential).toMatch(/^[a-f0-9]{64}$/);
    expect(first.id).not.toBe(second.id);
    expect(first.credential).not.toBe(second.credential);
    expect(await tasks(first)).toEqual([]);
    const stored = await db.prepare('SELECT * FROM lists WHERE id = ?1').bind(first.id).first();
    expect(stored).toEqual({
      id: first.id,
      credential_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(JSON.stringify(stored)).not.toContain(first.credential);
  });

  it('trims titles, allows duplicates, and returns stable active tasks newest first', async () => {
    const list = await createList();
    const first = await createTask(list, '  Same title \n');
    const second = await createTask(list, 'Same title');
    expect(first).toEqual({ id: expect.any(String), title: 'Same title', completed: false });
    expect(first.id).not.toBe(second.id);
    expect(await tasks(list)).toEqual([second, first]);
  });

  it('edits fields atomically, preserves position, and sets completion idempotently', async () => {
    const list = await createList();
    const first = await createTask(list, 'First');
    const second = await createTask(list, 'Second');
    const path = `/api/lists/${list.id}/tasks/${first.id}`;
    for (let repeat = 0; repeat < 2; repeat++) {
      const response = await request(path, 'PATCH', list, { title: ' Edited ', completed: true });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        task: { ...first, title: 'Edited', completed: true },
      });
    }
    expect(await tasks(list)).toEqual([second, { ...first, title: 'Edited', completed: true }]);
    for (let repeat = 0; repeat < 2; repeat++) {
      expect((await request(path, 'PATCH', list, { completed: false })).status).toBe(200);
    }
    expect(await tasks(list)).toEqual([second, { ...first, title: 'Edited' }]);
    expect((await request(path, 'PATCH', list, { title: 'Only title' })).status).toBe(200);
    expect(await tasks(list)).toEqual([second, { ...first, title: 'Only title' }]);
  });

  it('keeps both lists isolated for reads, creates, edits, and deletes', async () => {
    const owner = await createList();
    const other = await createList();
    const saved = await createTask(owner, 'Private');
    const otherTask = await createTask(other, 'Other');
    for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
      const path = `/api/lists/${owner.id}/tasks${['PATCH', 'DELETE'].includes(method) ? `/${saved.id}` : ''}`;
      await error(
        await request(path, method, other, method === 'POST' ? { title: 'Injected' } : undefined),
        401,
        'access_denied',
      );
    }
    for (const method of ['PATCH', 'DELETE']) {
      await error(
        await request(
          `/api/lists/${other.id}/tasks/${saved.id}`,
          method,
          other,
          method === 'PATCH' ? { title: 'Stolen', completed: true } : undefined,
        ),
        404,
        'not_found',
      );
    }
    expect(await tasks(owner)).toEqual([saved]);
    expect(await tasks(other)).toEqual([otherTask]);
  });

  it.each([undefined, '', 'wrong', '0'.repeat(64)])(
    'denies missing or invalid credential %s without changing data',
    async (credential) => {
      const list = await createList();
      const saved = await createTask(list);
      const invalid = credential === undefined ? undefined : { ...list, credential };
      for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
        const path = `/api/lists/${list.id}/tasks${['PATCH', 'DELETE'].includes(method) ? `/${saved.id}` : ''}`;
        await error(
          await request(
            path,
            method,
            invalid,
            method === 'GET' || method === 'DELETE' ? undefined : { title: 'Changed' },
          ),
          401,
          'access_denied',
        );
      }
      expect(await tasks(list)).toEqual([saved]);
    },
  );

  it.each([
    {},
    { title: null },
    { title: 1 },
    { title: false },
    { title: '' },
    { title: ' \t\n' },
    { title: [] },
  ])('rejects invalid title %j for creation and update', async (body) => {
    const list = await createList();
    const saved = await createTask(list);
    await error(
      await request(`/api/lists/${list.id}/tasks`, 'POST', list, body),
      400,
      'invalid_input',
    );
    await error(
      await request(`/api/lists/${list.id}/tasks/${saved.id}`, 'PATCH', list, body),
      400,
      'invalid_input',
    );
    expect(await tasks(list)).toEqual([saved]);
  });

  it.each([null, 0, 1, 'true', 'false', [], {}])(
    'rejects completion %j without partially editing title',
    async (completed) => {
      const list = await createList();
      const saved = await createTask(list);
      await error(
        await request(`/api/lists/${list.id}/tasks/${saved.id}`, 'PATCH', list, {
          title: 'Changed',
          completed,
        }),
        400,
        'invalid_input',
      );
      expect(await tasks(list)).toEqual([saved]);
    },
  );

  it.each([null, [], 'title', 1, true])('rejects non-object JSON %j', async (body) => {
    const list = await createList();
    await error(
      await request(`/api/lists/${list.id}/tasks`, 'POST', list, body),
      400,
      'invalid_input',
    );
    expect(await tasks(list)).toEqual([]);
  });

  it('rejects malformed or oversized JSON and unexpected fields', async () => {
    const list = await createList();
    const saved = await createTask(list);
    for (const body of ['{', '', '{"title":"unterminated']) {
      const response = await app.request(
        `/api/lists/${list.id}/tasks`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${list.credential}` },
          body,
        },
        { TODOS: db },
      );
      await error(response, 400, 'invalid_input');
    }
    await error(
      await request(`/api/lists/${list.id}/tasks`, 'POST', list, { title: 'x'.repeat(17000) }),
      413,
      'invalid_input',
    );
    await error(
      await request(`/api/lists/${list.id}/tasks`, 'POST', list, { title: 'No', completed: true }),
      400,
      'invalid_input',
    );
    await error(
      await request(`/api/lists/${list.id}/tasks/${saved.id}`, 'PATCH', list, {
        title: 'No',
        list_id: 'other',
      }),
      400,
      'invalid_input',
    );
    expect(await tasks(list)).toEqual([saved]);
  });

  it('treats SQL syntax in titles and IDs as data', async () => {
    const list = await createList();
    const saved = await createTask(list, "'); DROP TABLE tasks; --");
    await error(
      await request(
        `/api/lists/${list.id}/tasks/${encodeURIComponent("' OR 1=1 --")}`,
        'DELETE',
        list,
      ),
      404,
      'not_found',
    );
    expect(await tasks(list)).toEqual([saved]);
  });

  it('deletes permanently and reports unknown tasks as JSON not-found', async () => {
    const list = await createList();
    const saved = await createTask(list);
    const path = `/api/lists/${list.id}/tasks/${saved.id}`;
    const response = await request(path, 'DELETE', list);
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expect(await tasks(list)).toEqual([]);
    await error(await request(path, 'DELETE', list), 404, 'not_found');
    await error(await request(path, 'PATCH', list, { completed: true }), 404, 'not_found');
  });

  it.each(['INSERT', 'UPDATE', 'DELETE'])(
    'reports %s storage failure and leaves stored tasks intact',
    async (operation) => {
      const list = await createList();
      const saved = await createTask(list);
      await db
        .prepare(
          `CREATE TRIGGER fail_write BEFORE ${operation} ON tasks BEGIN SELECT RAISE(ABORT, 'private database error'); END`,
        )
        .run();
      try {
        const path = `/api/lists/${list.id}/tasks${operation === 'INSERT' ? '' : `/${saved.id}`}`;
        const response = await request(
          path,
          operation === 'INSERT' ? 'POST' : operation === 'UPDATE' ? 'PATCH' : 'DELETE',
          list,
          operation === 'DELETE' ? undefined : { title: 'Changed' },
        );
        await error(response, 503, 'storage_error');
        expect(await tasks(list)).toEqual([saved]);
      } finally {
        await db.prepare('DROP TRIGGER fail_write').run();
      }
    },
  );

  it('reports list creation failures without returning an unusable credential', async () => {
    await db
      .prepare(
        "CREATE TRIGGER fail_list BEFORE INSERT ON lists BEGIN SELECT RAISE(ABORT, 'private error'); END",
      )
      .run();
    try {
      await error(await request('/api/lists', 'POST'), 503, 'storage_error');
      expect(await db.prepare('SELECT COUNT(*) AS count FROM lists').first('count')).toBe(0);
    } finally {
      await db.prepare('DROP TRIGGER fail_list').run();
    }
  });

  it('reports read and authorization storage failures without exposing internals', async () => {
    const list = await createList();
    await db.prepare('ALTER TABLE tasks RENAME TO unavailable_tasks').run();
    try {
      const response = await request(`/api/lists/${list.id}/tasks`, 'GET', list);
      expect(await response.clone().text()).not.toContain('unavailable_tasks');
      await error(response, 503, 'storage_error');
    } finally {
      await db.prepare('ALTER TABLE unavailable_tasks RENAME TO tasks').run();
    }
    await db.prepare('ALTER TABLE lists RENAME TO unavailable_lists').run();
    try {
      await error(await request(`/api/lists/${list.id}/tasks`, 'GET', list), 503, 'storage_error');
    } finally {
      await db.prepare('ALTER TABLE unavailable_lists RENAME TO lists').run();
    }
  });
});

it('retains credentials, titles, order, completion, and deletions across D1 runtime restarts', async () => {
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    build: { ssr: 'src/index.ts', write: false },
    ssr: { noExternal: true, target: 'webworker' },
  });
  if (Array.isArray(output) || !('output' in output))
    throw new Error('Expected one Worker bundle.');
  const entry = output.output.find((chunk) => chunk.type === 'chunk' && chunk.isEntry);
  if (entry?.type !== 'chunk') throw new Error('Worker entry is missing.');
  const workerOptions: MiniflareOptions = {
    ...options,
    workers: [
      {
        config: {
          ...options.workers[0].config,
          manifest: {
            mainModule: 'index.js',
            modules: { 'index.js': { type: 'esm', contents: entry.code } },
          },
        },
      },
    ],
  };
  const directory = await mkdtemp(join(tmpdir(), 'tie-16-d1-'));
  let runtime = new Miniflare({ ...workerOptions, resourcePersistencePath: directory });
  try {
    const db = await runtime.getD1Database('TODOS');
    await migrate(db);
    const list = (await (
      await runtime.dispatchFetch('http://localhost/api/lists', { method: 'POST' })
    ).json()) as List;
    const path = `http://localhost/api/lists/${list.id}/tasks`;
    const headers = {
      Authorization: `Bearer ${list.credential}`,
      'Content-Type': 'application/json',
    };
    const created: Task[] = [];
    for (const title of ['First', 'Second', 'Deleted']) {
      const response = await runtime.dispatchFetch(path, {
        method: 'POST',
        headers,
        body: JSON.stringify({ title }),
      });
      created.unshift(((await response.json()) as { task: Task }).task);
    }
    expect(
      (
        await runtime.dispatchFetch(`${path}/${created[1].id}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ completed: true, title: 'Updated' }),
        })
      ).status,
    ).toBe(200);
    expect(
      (await runtime.dispatchFetch(`${path}/${created[0].id}`, { method: 'DELETE', headers }))
        .status,
    ).toBe(204);
    await runtime.dispose();
    runtime = new Miniflare({ ...workerOptions, resourcePersistencePath: directory });
    const response = await runtime.dispatchFetch(path, { headers });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      tasks: [{ ...created[1], title: 'Updated', completed: true }, created[2]],
    });
  } finally {
    await runtime.dispose();
    await rm(directory, { recursive: true, force: true });
  }
});
