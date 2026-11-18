import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import {
  acquireListAccess,
  fetchTodos,
  ListAccessChanged,
  ListAccessLost,
  ListStorageUnavailable,
  saveTodo,
  TodoTitleTooLong,
} from '../src/todos/todo-api.ts';
import { applySavedAction, filterTodos } from '../src/todos/todos.ts';

const listKey = 'engineering-workflow-lab.todo-list.v1';
const legacyKey = 'engineering-workflow-lab.todos.v1';
const access = { id: '7410c5a2-1948-47a1-8aa2-b56d8aa3fb90', credential: 'a'.repeat(64) };
const replacement = { id: 'e19a0535-5748-4fb0-a3f0-4dc685fe4f6c', credential: 'b'.repeat(64) };
const tasksPath = `/api/lists/${access.id}/tasks`;
const task = { id: '1', title: 'Task', completed: false };
let storage;

beforeEach(() => {
  storage = new Map();
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
      },
    },
  });
});
afterEach(() => {
  mock.restoreAll();
  delete globalThis.window;
});

test('creates one list, stores only access, and keeps the old browser tasks intact', async () => {
  const legacy = JSON.stringify([task]);
  storage.set(legacyKey, legacy);
  const api = mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(path, '/api/lists');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, undefined);
    return Response.json({ ...access, tasks: [] }, { status: 201 });
  });

  assert.deepEqual(await acquireListAccess(), { access, tasks: [] });
  assert.deepEqual(JSON.parse(storage.get(listKey)), access);
  assert.deepEqual(await acquireListAccess(), { access });
  assert.equal(storage.get(legacyKey), legacy);
  assert.equal(api.mock.callCount(), 1);
});

test('denied access keeps the existing credential until explicitly replaced', async () => {
  const saved = JSON.stringify(access);
  storage.set(listKey, saved);
  const api = mock.method(globalThis, 'fetch', async (path) => {
    if (path === tasksPath) return new Response(null, { status: 401 });
    assert.equal(path, '/api/lists');
    return Response.json(replacement, { status: 201 });
  });

  const opened = await acquireListAccess();
  await assert.rejects(fetchTodos(opened.access), ListAccessLost);
  assert.equal(storage.get(listKey), saved);
  assert.equal(api.mock.callCount(), 1);
  assert.deepEqual(await acquireListAccess(opened.access, true), {
    access: replacement,
    tasks: [],
  });
  assert.deepEqual(JSON.parse(storage.get(listKey)), replacement);
});

test('a malformed credential requires explicit recovery without making a request', async () => {
  storage.set(listKey, JSON.stringify({ ...access, id: '../../other/path' }));
  const api = mock.method(globalThis, 'fetch', async () => Response.json(replacement));
  await assert.rejects(acquireListAccess(), ListAccessLost);
  assert.equal(api.mock.callCount(), 0);
  assert.deepEqual(await acquireListAccess(null, true), { access: replacement, tasks: [] });
});

test('does not write to an obsolete list after storage changes in another tab', async () => {
  storage.set(listKey, JSON.stringify(replacement));
  const api = mock.method(globalThis, 'fetch', async () => Response.json({ task }));
  await assert.rejects(saveTodo(access, { type: 'add', title: 'Task' }), ListAccessChanged);
  assert.deepEqual(await acquireListAccess(access), { access: replacement });

  storage.delete(listKey);
  await assert.rejects(saveTodo(access, { type: 'add', title: 'Task' }), ListAccessLost);
  await assert.rejects(acquireListAccess(access), ListAccessLost);
  assert.equal(api.mock.callCount(), 0);
});

test('a blocked storage read prevents creating a list whose access cannot be saved', async () => {
  mock.method(window.localStorage, 'getItem', () => {
    throw new Error('Storage blocked');
  });
  const api = mock.method(globalThis, 'fetch', async () => Response.json(access));
  await assert.rejects(acquireListAccess(), ListStorageUnavailable);
  assert.equal(api.mock.callCount(), 0);
});

test('writes send validated titles and an explicit completion state to the same list', async () => {
  storage.set(listKey, JSON.stringify(access));
  const requests = [];
  mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(options.headers.Authorization, `Bearer ${access.credential}`);
    assert.equal(options.redirect, 'error');
    requests.push([path, options.method, options.body && JSON.parse(options.body)]);
    return options.method === 'DELETE'
      ? new Response(null, { status: 204 })
      : Response.json({ task });
  });

  assert.deepEqual(await saveTodo(access, { type: 'add', title: ' Task ' }), task);
  await saveTodo(access, { type: 'edit', id: task.id, title: ' Renamed ' });
  await saveTodo(access, { type: 'set-completed', id: task.id, completed: false });
  await saveTodo(access, { type: 'delete', id: task.id });
  assert.deepEqual(requests, [
    [tasksPath, 'POST', { title: 'Task' }],
    [`${tasksPath}/${task.id}`, 'PATCH', { title: 'Renamed' }],
    [`${tasksPath}/${task.id}`, 'PATCH', { completed: false }],
    [`${tasksPath}/${task.id}`, 'DELETE', undefined],
  ]);
});

test('reports the server request size limit on writes separately from transient failures', async () => {
  storage.set(listKey, JSON.stringify(access));
  mock.method(globalThis, 'fetch', async () => new Response(null, { status: 413 }));
  await assert.rejects(
    saveTodo(access, { type: 'add', title: 'x'.repeat(16_500) }),
    TodoTitleTooLong,
  );
});

test('keeps temporary failures and invalid responses distinct from empty lists', async () => {
  const api = mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(fetchTodos(access), /Todo API request failed/);
  api.mock.mockImplementation(async () => Response.json({ tasks: [{ ...task, completed: 1 }] }));
  await assert.rejects(fetchTodos(access), /Invalid tasks response/);
  api.mock.mockImplementation(async () => Response.json({ tasks: [] }));
  assert.deepEqual(await fetchTodos(access), []);
});

test('filters active and completed tasks without changing their order', () => {
  const active = [task, { ...task, id: '3' }];
  const completed = { ...task, id: '2', completed: true };
  const todos = [active[0], completed, active[1]];
  assert.deepEqual(filterTodos(todos, 'All'), todos);
  assert.deepEqual(filterTodos(todos, 'Active'), active);
  assert.deepEqual(filterTodos(todos, 'Completed'), [completed]);
});

test('applies confirmed saves to the list in place', () => {
  const other = { ...task, id: '2', title: 'Other' };
  const added = { ...task, id: '3', title: 'Added' };
  const renamed = { ...task, title: 'Renamed' };
  const todos = [task, other];
  assert.deepEqual(applySavedAction(todos, { type: 'add', title: 'Added' }, added), [
    added,
    task,
    other,
  ]);
  assert.deepEqual(applySavedAction(todos, { type: 'edit', id: '1', title: 'Renamed' }, renamed), [
    renamed,
    other,
  ]);
  assert.deepEqual(applySavedAction(todos, { type: 'delete', id: '1' }, null), [other]);
  assert.equal(applySavedAction(todos, { type: 'edit', id: '1', title: 'x' }, null), todos);
});
