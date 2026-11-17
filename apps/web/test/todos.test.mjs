import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { filterTodos, loadTodos, saveTodos, TODO_STORAGE_KEY, updateTodos } from '../src/todos.ts';

beforeEach(() => {
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true, writable: true });
});
afterEach(() => {
  mock.restoreAll();
  delete globalThis.window;
});

function storage(initial = null) {
  let saved = initial;
  mock.property(globalThis, 'window', {
    localStorage: {
      getItem(key) {
        assert.equal(key, TODO_STORAGE_KEY);
        return saved;
      },
      setItem(key, value) {
        assert.equal(key, TODO_STORAGE_KEY);
        saved = value;
      },
    },
  });
}

test('adds trimmed active tasks first and permits duplicate titles', () => {
  const first = updateTodos([], { type: 'add', id: '1', title: '  A task  ' });
  const second = updateTodos(first, { type: 'add', id: '2', title: 'A task' });
  assert.deepEqual(second, [
    { id: '2', title: 'A task', completed: false },
    { id: '1', title: 'A task', completed: false },
  ]);
  assert.equal(first.length, 1);
});

test('rejects blank additions and edits without changing existing tasks', () => {
  const todos = [{ id: '1', title: 'Original', completed: false }];
  for (const title of ['', ' \n\t ']) {
    for (const type of ['add', 'edit']) {
      assert.equal(updateTodos(todos, { type, id: '1', title }), todos);
    }
  }
});

test('edits, completes, reopens, and deletes only the selected task without reordering', () => {
  const original = [
    { id: '2', title: 'Second', completed: false },
    { id: '1', title: 'First', completed: false },
  ];
  let todos = updateTodos(original, { type: 'edit', id: '1', title: ' Revised ' });
  assert.deepEqual(
    todos.map((todo) => todo.title),
    ['Second', 'Revised'],
  );
  todos = updateTodos(todos, { type: 'toggle', id: '1' });
  assert.deepEqual(todos, [original[0], { id: '1', title: 'Revised', completed: true }]);
  assert.deepEqual(filterTodos(todos, 'All'), todos);
  assert.deepEqual(filterTodos(todos, 'Active'), [todos[0]]);
  assert.deepEqual(filterTodos(todos, 'Completed'), [todos[1]]);
  todos = updateTodos(todos, { type: 'toggle', id: '1' });
  assert.equal(filterTodos(todos, 'Completed').length, 0);
  assert.equal(filterTodos(todos, 'Active').length, 2);
  assert.deepEqual(updateTodos(todos, { type: 'delete', id: '1' }), [original[0]]);
  assert.equal(original[1].title, 'First');
  assert.equal(original[1].completed, false);
});

test('restores titles, order and completion after saving, including deletion and an empty list', () => {
  storage();
  assert.deepEqual(loadTodos(), { todos: [], storageWarning: false });
  let todos = [
    { id: '2', title: 'Second', completed: true },
    { id: '1', title: 'First', completed: false },
  ];
  assert.equal(saveTodos(todos), true);
  assert.deepEqual(loadTodos(), { todos, storageWarning: false });
  todos = updateTodos(todos, { type: 'delete', id: '2' });
  assert.equal(saveTodos(todos), true);
  assert.deepEqual(loadTodos().todos, todos);
  assert.equal(saveTodos([]), true);
  assert.deepEqual(loadTodos(), { todos: [], storageWarning: false });
});

test('rejects malformed JSON, invalid task fields, and duplicate identities with a warning', () => {
  const valid = { id: '1', title: 'Task', completed: false };
  for (const value of [
    '{broken',
    'null',
    '{}',
    'true',
    JSON.stringify([null]),
    JSON.stringify([{ ...valid, id: '' }]),
    JSON.stringify([{ ...valid, title: '  ' }]),
    JSON.stringify([{ ...valid, completed: 'false' }]),
    JSON.stringify([{ ...valid, title: 1 }]),
    JSON.stringify([valid, valid]),
    JSON.stringify([valid, {}]),
  ]) {
    storage(value);
    assert.deepEqual(loadTodos(), { todos: [], storageWarning: true });
    mock.restoreAll();
  }
});

test('handles blocked storage access, read failures, and write failures without throwing', () => {
  mock.property(globalThis, 'window', {
    get localStorage() {
      throw new Error('Storage blocked');
    },
  });
  assert.deepEqual(loadTodos(), { todos: [], storageWarning: true });
  assert.equal(saveTodos([]), false);
  mock.restoreAll();
  mock.property(globalThis, 'window', {
    localStorage: {
      getItem() {
        throw new Error('Read failed');
      },
      setItem() {
        throw new Error('Quota exceeded');
      },
    },
  });
  assert.deepEqual(loadTodos(), { todos: [], storageWarning: true });
  assert.equal(saveTodos([{ id: '1', title: 'Still usable', completed: false }]), false);
});
