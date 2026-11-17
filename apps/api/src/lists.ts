import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

type TaskRow = { id: string; title: string; completed: number };

class InvalidInput extends Error {}

async function credentialHash(credential: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(credential));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function task(row: TaskRow) {
  return { id: row.id, title: row.title, completed: row.completed === 1 };
}

async function rows<T>(statement: D1PreparedStatement): Promise<T[]> {
  const result = await statement.all<T>();
  if (!result.success) throw new Error('Storage operation failed');
  return result.results;
}

async function input(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new InvalidInput('A JSON object is required.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new InvalidInput('A JSON object is required.');
  }
  return body as Record<string, unknown>;
}

function title(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new InvalidInput('Title must be a non-empty string.');
  }
  return value.trim();
}

const lists = new Hono<{ Bindings: Env }>();

lists.use('*', async (context, next) => {
  context.header('Cache-Control', 'no-store');
  await next();
});

lists.onError((error, context) => {
  if (error instanceof InvalidInput) {
    return context.json({ error: { code: 'invalid_input', message: error.message } }, 400);
  }
  // Do not log SQL errors: they may contain titles or credential hashes.
  return context.json(
    { error: { code: 'storage_error', message: 'Storage is temporarily unavailable.' } },
    503,
  );
});

lists.use(
  '*',
  bodyLimit({
    maxSize: 16 * 1024,
    onError: (context) =>
      context.json(
        { error: { code: 'invalid_input', message: 'Request body is too large.' } },
        413,
      ),
  }),
);

lists.post('/', async (context) => {
  const id = crypto.randomUUID();
  const credential = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  await rows(
    context.env.TODOS.prepare('INSERT INTO lists (id, credential_hash) VALUES (?1, ?2)').bind(
      id,
      await credentialHash(credential),
    ),
  );
  return context.json({ id, credential, tasks: [] }, 201);
});

lists.use('/:listId/*', async (context, next) => {
  const match = /^Bearer ([a-f0-9]{64})$/i.exec(context.req.header('Authorization') ?? '');
  if (match) {
    const found = await rows(
      context.env.TODOS.prepare('SELECT id FROM lists WHERE id = ?1 AND credential_hash = ?2').bind(
        context.req.param('listId'),
        await credentialHash(match[1]),
      ),
    );
    if (found.length > 0) {
      await next();
      return;
    }
  }
  context.header('WWW-Authenticate', 'Bearer');
  return context.json(
    { error: { code: 'access_denied', message: 'Valid list credentials are required.' } },
    401,
  );
});

lists.get('/:listId/tasks', async (context) => {
  const result = await rows<TaskRow>(
    context.env.TODOS.prepare(
      'SELECT id, title, completed FROM tasks WHERE list_id = ?1 ORDER BY sequence DESC',
    ).bind(context.req.param('listId')),
  );
  return context.json({ tasks: result.map(task) });
});

lists.post('/:listId/tasks', async (context) => {
  const body = await input(context.req.raw);
  const cleanedTitle = title(body.title);
  if (Object.keys(body).some((key) => key !== 'title')) {
    throw new InvalidInput('Only title may be supplied when creating a task.');
  }
  const [created] = await rows<TaskRow>(
    context.env.TODOS.prepare(
      'INSERT INTO tasks (id, list_id, title) VALUES (?1, ?2, ?3) RETURNING id, title, completed',
    ).bind(crypto.randomUUID(), context.req.param('listId'), cleanedTitle),
  );
  return context.json({ task: task(created) }, 201);
});

lists.patch('/:listId/tasks/:taskId', async (context) => {
  const body = await input(context.req.raw);
  const hasTitle = Object.hasOwn(body, 'title');
  const hasCompleted = Object.hasOwn(body, 'completed');
  if (
    (!hasTitle && !hasCompleted) ||
    Object.keys(body).some((key) => key !== 'title' && key !== 'completed')
  ) {
    throw new InvalidInput('Supply title and/or completed.');
  }
  const cleanedTitle = hasTitle ? title(body.title) : null;
  if (hasCompleted && typeof body.completed !== 'boolean') {
    throw new InvalidInput('Completed must be a boolean.');
  }
  // One statement validates ownership and changes both fields atomically.
  const [updated] = await rows<TaskRow>(
    context.env.TODOS.prepare(
      `UPDATE tasks SET title = COALESCE(?1, title), completed = COALESCE(?2, completed)
     WHERE list_id = ?3 AND id = ?4 RETURNING id, title, completed`,
    ).bind(
      cleanedTitle,
      hasCompleted ? Number(body.completed) : null,
      context.req.param('listId'),
      context.req.param('taskId'),
    ),
  );
  if (!updated) {
    return context.json({ error: { code: 'not_found', message: 'Task not found.' } }, 404);
  }
  return context.json({ task: task(updated) });
});

lists.delete('/:listId/tasks/:taskId', async (context) => {
  const result = await rows(
    context.env.TODOS.prepare('DELETE FROM tasks WHERE list_id = ?1 AND id = ?2 RETURNING id').bind(
      context.req.param('listId'),
      context.req.param('taskId'),
    ),
  );
  if (!result.length) {
    return context.json({ error: { code: 'not_found', message: 'Task not found.' } }, 404);
  }
  return context.body(null, 204);
});

export default lists;
