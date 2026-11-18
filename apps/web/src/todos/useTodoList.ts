import { useCallback, useEffect, useRef, useState } from 'react';
import {
  acquireListAccess,
  fetchTodos,
  type ListAccess,
  ListAccessChanged,
  ListAccessLost,
  ListStorageUnavailable,
  saveTodo,
  TodoTitleTooLong,
} from './todo-api.ts';
import { applySavedAction, type Todo, type TodoAction } from './todos.ts';

export type Pending = 'load' | 'save';
export type AccessProblem = 'lost' | 'changed';

const saveErrors: Record<TodoAction['type'], string> = {
  add: 'Couldn’t confirm the new task was saved. Refresh tasks before trying again.',
  edit: 'Couldn’t save the task title. Try saving again or refresh tasks.',
  'set-completed': 'Couldn’t change the task status. Try again or refresh tasks.',
  delete: 'Couldn’t confirm the task was deleted. Refresh tasks before trying again.',
};

function failureMessage(error: unknown, fallback: string): string {
  if (error instanceof ListStorageUnavailable) {
    return 'Allow browser storage for this site and try again to keep access to your list.';
  }
  if (error instanceof TodoTitleTooLong) {
    return 'This title is too long. Shorten it and try again.';
  }
  return fallback;
}

export function useTodoList() {
  const access = useRef<ListAccess | null>(null);
  const running = useRef(false);
  const [pending, setPending] = useState<Pending | null>('load');
  const [accessProblem, setAccessProblem] = useState<AccessProblem | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [todos, setTodos] = useState<Todo[] | null>(null);

  /** Runs one operation at a time and turns its errors into UI state. */
  const run = useCallback(
    async (kind: Pending, operation: () => Promise<void>, fallbackMessage: string) => {
      if (running.current) return false;
      running.current = true;
      setPending(kind);
      setFailure(null);
      try {
        await operation();
        return true;
      } catch (error) {
        if (error instanceof ListAccessLost) {
          setAccessProblem('lost');
        } else if (error instanceof ListAccessChanged) {
          setAccessProblem('changed');
        } else {
          setFailure(failureMessage(error, fallbackMessage));
        }
        return false;
      } finally {
        running.current = false;
        setPending(null);
      }
    },
    [],
  );

  const load = useCallback(
    (replace = false) =>
      run(
        'load',
        async () => {
          const current = access.current;
          const opened = await acquireListAccess(current, replace);
          if (current && current.id !== opened.access.id) setAccessProblem('changed');
          try {
            setTodos(opened.tasks ?? (await fetchTodos(opened.access)));
          } catch (error) {
            if (error instanceof ListAccessLost) access.current = opened.access;
            throw error;
          }
          access.current = opened.access;
          setAccessProblem(null);
        },
        replace ? 'Couldn’t start a new list. Try again.' : 'Couldn’t load your tasks. Try again.',
      ),
    [run],
  );

  useEffect(() => {
    void load();
  }, [load]);

  function act(action: TodoAction) {
    const current = access.current;
    if (!current || accessProblem || !todos) return Promise.resolve(false);
    return run(
      'save',
      async () => {
        const saved = await saveTodo(current, action);
        setTodos((previous) => previous && applySavedAction(previous, action, saved));
      },
      saveErrors[action.type],
    );
  }

  return { accessProblem, act, failure, load, pending, todos };
}
