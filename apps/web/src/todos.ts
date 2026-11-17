export type Todo = { id: string; title: string; completed: boolean };
export type TodoFilter = 'All' | 'Active' | 'Completed';
export type TodoAction =
  | { type: 'add'; id: string; title: string }
  | { type: 'edit'; id: string; title: string }
  | { type: 'toggle'; id: string }
  | { type: 'delete'; id: string };

export const TODO_STORAGE_KEY = 'engineering-workflow-lab.todos.v1';
export const TITLE_ERROR = 'Enter a task title.';
export const STORAGE_WARNING =
  'Browser storage is unavailable or contains invalid data. Changes may not persist after you leave or reload this page.';

export function updateTodos(todos: Todo[], action: TodoAction): Todo[] {
  if (action.type === 'add' || action.type === 'edit') {
    const title = action.title.trim();
    if (!title) return todos;
    if (action.type === 'add') {
      return [{ id: action.id, title, completed: false }, ...todos];
    }
    return todos.map((todo) => (todo.id === action.id ? { ...todo, title } : todo));
  }
  if (action.type === 'delete') return todos.filter((todo) => todo.id !== action.id);
  return todos.map((todo) =>
    todo.id === action.id ? { ...todo, completed: !todo.completed } : todo,
  );
}

export function filterTodos(todos: Todo[], filter: TodoFilter): Todo[] {
  return todos.filter((todo) =>
    filter === 'All' ? true : filter === 'Completed' ? todo.completed : !todo.completed,
  );
}

// Access storage inside the try block: the browser can throw even when reading the property.
export function loadTodos(): { todos: Todo[]; storageWarning: boolean } {
  try {
    const saved = window.localStorage.getItem(TODO_STORAGE_KEY);
    if (saved === null) return { todos: [], storageWarning: false };
    const data: unknown = JSON.parse(saved);
    const ids = new Set<string>();
    if (
      !Array.isArray(data) ||
      !data.every((todo: unknown): todo is Todo => {
        if (
          typeof todo !== 'object' ||
          todo === null ||
          !('id' in todo) ||
          typeof todo.id !== 'string' ||
          !todo.id.trim() ||
          ids.has(todo.id) ||
          !('title' in todo) ||
          typeof todo.title !== 'string' ||
          !todo.title.trim() ||
          !('completed' in todo) ||
          typeof todo.completed !== 'boolean'
        ) {
          return false;
        }
        ids.add(todo.id);
        return true;
      })
    ) {
      return { todos: [], storageWarning: true };
    }
    return {
      todos: data.map(({ id, title, completed }) => ({ id, title: title.trim(), completed })),
      storageWarning: false,
    };
  } catch {
    return { todos: [], storageWarning: true };
  }
}

export function saveTodos(todos: Todo[]): boolean {
  try {
    window.localStorage.setItem(TODO_STORAGE_KEY, JSON.stringify(todos));
    return true;
  } catch {
    return false;
  }
}
