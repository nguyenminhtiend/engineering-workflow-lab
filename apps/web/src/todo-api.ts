import { isTodo, type Todo, type TodoAction } from './todos.ts';

export type ListAccess = { id: string; credential: string };

const LIST_STORAGE_KEY = 'engineering-workflow-lab.todo-list.v1';
const LISTS_PATH = '/api/lists';

export class ListAccessLost extends Error {}
export class ListAccessChanged extends Error {}
export class ListStorageUnavailable extends Error {}
export class TodoTitleTooLong extends Error {}

function isListAccess(value: unknown): value is ListAccess {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.id) &&
    'credential' in value &&
    typeof value.credential === 'string' &&
    /^[a-f0-9]{64}$/i.test(value.credential)
  );
}

function readListAccess(): ListAccess | 'invalid' | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(LIST_STORAGE_KEY);
  } catch {
    throw new ListStorageUnavailable();
  }
  if (raw === null) return null;
  try {
    const saved: unknown = JSON.parse(raw);
    return isListAccess(saved) ? { id: saved.id, credential: saved.credential } : 'invalid';
  } catch {
    return 'invalid';
  }
}

async function request(path: string, method: string, access?: ListAccess, body?: object) {
  const response = await fetch(`${LISTS_PATH}${access ? `/${access.id}` : ''}${path}`, {
    method,
    headers: {
      ...(access && { Authorization: `Bearer ${access.credential}` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (access && response.status === 401) throw new ListAccessLost();
  if (body && response.status === 413) throw new TodoTitleTooLong();
  if (!response.ok) throw new Error('Todo API request failed');
  return response;
}

function withListLock<T>(operation: () => Promise<T>): Promise<T> {
  // Serialize writes and list replacement across tabs in the same browser.
  return navigator.locks?.request(LIST_STORAGE_KEY, operation) ?? operation();
}

export function acquireListAccess(current: ListAccess | null = null, replace = false) {
  return withListLock(async (): Promise<{ access: ListAccess; tasks?: Todo[] }> => {
    const saved = readListAccess();
    if (saved && saved !== 'invalid' && (!replace || saved.id !== current?.id)) {
      return { access: saved };
    }
    if (!replace && (saved === 'invalid' || current)) throw new ListAccessLost();

    const response = await request('', 'POST');
    const created: unknown = await response.json();
    if (!isListAccess(created)) throw new Error('Invalid list response');
    const access = { id: created.id, credential: created.credential };
    try {
      window.localStorage.setItem(LIST_STORAGE_KEY, JSON.stringify(access));
    } catch {
      throw new ListStorageUnavailable();
    }
    return { access, tasks: [] };
  });
}

export async function fetchTodos(access: ListAccess): Promise<Todo[]> {
  const response = await request('/tasks', 'GET', access);
  const data: unknown = await response.json();
  if (
    typeof data !== 'object' ||
    data === null ||
    !('tasks' in data) ||
    !Array.isArray(data.tasks) ||
    !data.tasks.every(isTodo)
  ) {
    throw new Error('Invalid tasks response');
  }
  return data.tasks;
}

export function saveTodo(access: ListAccess, action: TodoAction): Promise<Todo | null> {
  return withListLock(async () => {
    const saved = readListAccess();
    if (!saved || saved === 'invalid') throw new ListAccessLost();
    if (saved.id !== access.id || saved.credential !== access.credential) {
      throw new ListAccessChanged();
    }
    return writeTodo(access, action);
  });
}

async function writeTodo(access: ListAccess, action: TodoAction): Promise<Todo | null> {
  if (action.type === 'delete') {
    const response = await request(`/tasks/${encodeURIComponent(action.id)}`, 'DELETE', access);
    if (response.status !== 204) throw new Error('Invalid delete response');
    return null;
  }
  const response =
    action.type === 'add'
      ? await request('/tasks', 'POST', access, { title: action.title.trim() })
      : await request(
          `/tasks/${encodeURIComponent(action.id)}`,
          'PATCH',
          access,
          action.type === 'edit' ? { title: action.title.trim() } : { completed: action.completed },
        );
  const data: unknown = await response.json();
  if (typeof data !== 'object' || data === null || !('task' in data) || !isTodo(data.task)) {
    throw new Error('Invalid task response');
  }
  return data.task;
}
