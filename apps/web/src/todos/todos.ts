import { isRecord } from '../is-record.ts';

export type Todo = { id: string; title: string; completed: boolean };
export type TodoAction =
  | { type: 'add'; title: string }
  | { type: 'edit'; id: string; title: string }
  | { type: 'set-completed'; id: string; completed: boolean }
  | { type: 'delete'; id: string };

export const TODO_FILTERS = ['All', 'Active', 'Completed'] as const;
export type TodoFilter = (typeof TODO_FILTERS)[number];

export const TITLE_ERROR = 'Enter a task title.';

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isTodo(value: unknown): value is Todo {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.title) &&
    typeof value.completed === 'boolean'
  );
}

export function filterTodos(todos: Todo[], filter: TodoFilter): Todo[] {
  return todos.filter((todo) => filter === 'All' || todo.completed === (filter === 'Completed'));
}

/** Returns the list after the server confirmed `action`. `saved` is null for a delete. */
export function applySavedAction(todos: Todo[], action: TodoAction, saved: Todo | null): Todo[] {
  if (!saved) {
    return action.type === 'delete' ? todos.filter((todo) => todo.id !== action.id) : todos;
  }
  if (action.type === 'add') return [saved, ...todos];
  return todos.map((todo) => (todo.id === saved.id ? saved : todo));
}
