export type Todo = { id: string; title: string; completed: boolean };
export type TodoFilter = 'All' | 'Active' | 'Completed';
export type TodoAction =
  | { type: 'add'; title: string }
  | { type: 'edit'; id: string; title: string }
  | { type: 'set-completed'; id: string; completed: boolean }
  | { type: 'delete'; id: string };

export const TITLE_ERROR = 'Enter a task title.';

export function isTodo(value: unknown): value is Todo {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    !!value.id.trim() &&
    'title' in value &&
    typeof value.title === 'string' &&
    !!value.title.trim() &&
    'completed' in value &&
    typeof value.completed === 'boolean'
  );
}

export function filterTodos(todos: Todo[], filter: TodoFilter): Todo[] {
  return todos.filter((todo) =>
    filter === 'All' ? true : filter === 'Completed' ? todo.completed : !todo.completed,
  );
}
