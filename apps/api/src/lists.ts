import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { bearerCredential, createCredential, hashCredential } from './credentials.ts';
import { errorResponse, InvalidInput } from './errors.ts';
import {
  createList,
  deleteTask,
  insertTask,
  listMatchesCredential,
  listTasks,
  updateTask,
} from './storage.ts';
import { parseNewTask, parseTaskChanges, readJsonObject } from './validation.ts';

const lists = new Hono<{ Bindings: Env }>();

lists.use('*', async (context, next) => {
  context.header('Cache-Control', 'no-store');
  await next();
});

lists.onError((error, context) => {
  if (error instanceof InvalidInput) {
    return errorResponse(context, 400, 'invalid_input', error.message);
  }
  // Do not log SQL errors: they may contain titles or credential hashes.
  return errorResponse(context, 503, 'storage_error', 'Storage is temporarily unavailable.');
});

lists.use(
  '*',
  bodyLimit({
    maxSize: 16 * 1024,
    onError: (context) =>
      errorResponse(context, 413, 'invalid_input', 'Request body is too large.'),
  }),
);

lists.post('/', async (context) => {
  const id = crypto.randomUUID();
  const credential = createCredential();
  await createList(context.env.TODOS, id, await hashCredential(credential));
  return context.json({ id, credential, tasks: [] }, 201);
});

// Every route below needs the list's credential as a Bearer token.
lists.use('/:listId/*', async (context, next) => {
  const credential = bearerCredential(context.req.header('Authorization'));
  if (
    credential &&
    (await listMatchesCredential(
      context.env.TODOS,
      context.req.param('listId'),
      await hashCredential(credential),
    ))
  ) {
    await next();
    return;
  }
  context.header('WWW-Authenticate', 'Bearer');
  return errorResponse(context, 401, 'access_denied', 'Valid list credentials are required.');
});

lists.get('/:listId/tasks', async (context) => {
  const tasks = await listTasks(context.env.TODOS, context.req.param('listId'));
  return context.json({ tasks });
});

lists.post('/:listId/tasks', async (context) => {
  const { title } = parseNewTask(await readJsonObject(context.req.raw));
  const task = await insertTask(context.env.TODOS, context.req.param('listId'), title);
  return context.json({ task }, 201);
});

lists.patch('/:listId/tasks/:taskId', async (context) => {
  const changes = parseTaskChanges(await readJsonObject(context.req.raw));
  const task = await updateTask(
    context.env.TODOS,
    context.req.param('listId'),
    context.req.param('taskId'),
    changes,
  );
  if (!task) return errorResponse(context, 404, 'not_found', 'Task not found.');
  return context.json({ task });
});

lists.delete('/:listId/tasks/:taskId', async (context) => {
  const deleted = await deleteTask(
    context.env.TODOS,
    context.req.param('listId'),
    context.req.param('taskId'),
  );
  if (!deleted) return errorResponse(context, 404, 'not_found', 'Task not found.');
  return context.body(null, 204);
});

export default lists;
