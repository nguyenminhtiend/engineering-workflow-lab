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
} from './todo-api';
import type { Todo, TodoAction } from './todos';

const saveErrors = {
  add: 'Couldn’t confirm the new task was saved. Refresh tasks before trying again.',
  edit: 'Couldn’t save the task title. Try saving again or refresh tasks.',
  'set-completed': 'Couldn’t change the task status. Try again or refresh tasks.',
  delete: 'Couldn’t confirm the task was deleted. Refresh tasks before trying again.',
};

export function useTodoList() {
  const access = useRef<ListAccess | null>(null);
  const running = useRef(false);
  const [pending, setPending] = useState<'load' | 'save' | null>('load');
  const [accessProblem, setAccessProblem] = useState<'lost' | 'changed' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [todos, setTodos] = useState<Todo[] | null>(null);

  const run = useCallback(
    async (kind: 'load' | 'save', operation: () => Promise<void>, message: string) => {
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
        } else if (error instanceof ListStorageUnavailable) {
          setFailure(
            'Allow browser storage for this site and try again to keep access to your list.',
          );
        } else if (error instanceof TodoTitleTooLong) {
          setFailure('This title is too long. Shorten it and try again.');
        } else {
          setFailure(message);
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
        const result = await saveTodo(current, action);
        setTodos((previous) => {
          if (!previous) return previous;
          if (!result && action.type === 'delete') {
            return previous.filter((todo) => todo.id !== action.id);
          }
          if (!result) return previous;
          if (action.type === 'add') return [result, ...previous];
          return previous.map((todo) => (todo.id === result.id ? result : todo));
        });
      },
      saveErrors[action.type],
    );
  }

  return { accessProblem, act, failure, load, pending, todos };
}
