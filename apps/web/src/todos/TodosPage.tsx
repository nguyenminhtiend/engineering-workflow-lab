import { type FormEvent, useEffect, useRef, useState } from 'react';
import { RecoveryNotice } from './RecoveryNotice.tsx';
import { TodoFilters } from './TodoFilters.tsx';
import { TodoItem } from './TodoItem.tsx';
import { filterTodos, TITLE_ERROR, type TodoAction, type TodoFilter } from './todos.ts';
import { type Pending, useTodoList } from './useTodoList.ts';

const statusText: Record<Pending, string> = {
  load: 'Loading tasks…',
  save: 'Saving changes…',
};

function taskSummary(count: number, filter: TodoFilter): string {
  const kind = filter === 'All' ? '' : `${filter.toLowerCase()} `;
  return `${count} ${kind}${count === 1 ? 'task' : 'tasks'}`;
}

export function TodosPage() {
  const { accessProblem, act, failure, load, pending, todos } = useTodoList();
  const [title, setTitle] = useState('');
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<TodoFilter>('All');
  const input = useRef<HTMLInputElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const recoveryButton = useRef<HTMLButtonElement>(null);
  const writeOrigin = useRef<HTMLElement | null>(null);
  const recoveryOrigin = useRef<HTMLButtonElement | null>(null);
  const needsRecovery = Boolean(accessProblem || failure);
  const locked = pending !== null || accessProblem !== null || todos === null;
  const visible = filterTodos(todos ?? [], filter);

  useEffect(() => {
    if (pending) return;
    const focused = document.activeElement;
    const recovering = recoveryOrigin.current;
    recoveryOrigin.current = null;
    const focusWasOnRecovery = recovering && (focused === recovering || focused === document.body);
    if (needsRecovery) {
      if (focused === writeOrigin.current || focusWasOnRecovery) recoveryButton.current?.focus();
    } else if (focusWasOnRecovery) {
      const target = writeOrigin.current?.isConnected ? writeOrigin.current : input.current;
      target?.focus();
      writeOrigin.current = null;
    }
  }, [needsRecovery, pending]);

  async function actOnTask(action: TodoAction) {
    const focused = document.activeElement;
    writeOrigin.current = focused instanceof HTMLElement ? focused : null;
    const saved = await act(action);
    if (saved) writeOrigin.current = null;
    if (
      saved &&
      document.activeElement === focused &&
      (action.type === 'delete' || (action.type === 'set-completed' && filter !== 'All'))
    ) {
      listHeading.current?.focus();
    }
    return saved;
  }

  function recover() {
    if (pending) return;
    recoveryOrigin.current = recoveryButton.current;
    void load(accessProblem === 'lost');
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    if (!title.trim()) {
      setError(true);
      input.current?.focus();
      return;
    }
    const focused = document.activeElement;
    if (await actOnTask({ type: 'add', title })) {
      setTitle('');
      setError(false);
      if (document.activeElement === focused) input.current?.focus();
    }
  }

  return (
    <main className="todos-page">
      <div className="todos-layout">
        <a className="todo-back" href="/">
          ← Back to welcome
        </a>
        <header>
          <h1>Your todo list</h1>
          <p>Your tasks are saved online. Use this browser to reopen your list.</p>
          <div className="todo-status" role="status">
            {pending ? statusText[pending] : null}
          </div>
        </header>
        {needsRecovery ? (
          <RecoveryNotice
            accessProblem={accessProblem}
            busy={pending !== null}
            buttonRef={recoveryButton}
            failure={failure}
            hasTodos={todos !== null}
            onRecover={recover}
          />
        ) : null}
        {todos !== null ? (
          <>
            <form className="todo-add" onSubmit={add}>
              <label htmlFor="new-todo">Task title</label>
              <div className="todo-add-controls">
                <input
                  aria-describedby={error ? 'new-todo-error' : undefined}
                  aria-invalid={error}
                  id="new-todo"
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setError(false);
                  }}
                  readOnly={pending !== null}
                  ref={input}
                  value={title}
                />
                <button aria-disabled={locked} type="submit">
                  Add task
                </button>
              </div>
              {error ? (
                <p id="new-todo-error" role="alert">
                  {TITLE_ERROR}
                </p>
              ) : null}
            </form>
            <section aria-labelledby="todo-list-heading">
              <h2 id="todo-list-heading" ref={listHeading} tabIndex={-1}>
                Tasks
              </h2>
              <TodoFilters busy={pending !== null} filter={filter} onChange={setFilter} />
              <p aria-live="polite" className="todo-summary">
                {taskSummary(visible.length, filter)}
              </p>
              {todos.length === 0 ? (
                <p className="todo-empty">No tasks yet. Add your first task above.</p>
              ) : visible.length === 0 ? (
                <p className="todo-empty">No {filter.toLowerCase()} tasks. Try another filter.</p>
              ) : (
                <ul className="todo-list">
                  {visible.map((todo) => (
                    <TodoItem key={todo.id} locked={locked} onAction={actOnTask} todo={todo} />
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}
