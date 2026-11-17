import { type FormEvent, useEffect, useRef, useState } from 'react';
import { filterTodos, TITLE_ERROR, type Todo, type TodoAction, type TodoFilter } from './todos';
import { useTodoList } from './useTodoList';

function TodoItem({
  todo,
  locked,
  onAction,
}: {
  todo: Todo;
  locked: boolean;
  onAction: (action: TodoAction) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(todo.title);
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  useEffect(() => {
    if (editing) {
      input.current?.focus();
    } else if (wasEditing.current) {
      editButton.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    if (!draft.trim()) {
      setError(true);
      input.current?.focus();
      return;
    }
    if (await onAction({ type: 'edit', id: todo.id, title: draft })) {
      setEditing(false);
    }
  }

  return (
    <li className="todo-item">
      {editing ? (
        <form className="todo-edit" onSubmit={save}>
          <label htmlFor={`edit-${todo.id}`}>Edit task title</label>
          <input
            aria-describedby={error ? `error-${todo.id}` : undefined}
            aria-invalid={error}
            id={`edit-${todo.id}`}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(false);
            }}
            readOnly={locked}
            ref={input}
            value={draft}
          />
          {error ? (
            <p id={`error-${todo.id}`} role="alert">
              {TITLE_ERROR}
            </p>
          ) : null}
          <div className="todo-actions">
            <button aria-disabled={locked} type="submit">
              Save
            </button>
            <button
              aria-disabled={locked}
              onClick={() => !locked && setEditing(false)}
              type="button"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <label className="todo-check">
            <input
              aria-disabled={locked}
              checked={todo.completed}
              onChange={(event) => {
                if (!locked)
                  void onAction({
                    type: 'set-completed',
                    id: todo.id,
                    completed: event.target.checked,
                  });
              }}
              type="checkbox"
            />
            <span className={todo.completed ? 'todo-completed' : undefined}>{todo.title}</span>
          </label>
          <div className="todo-actions">
            <button
              aria-disabled={locked}
              aria-label={`Edit ${todo.title}`}
              onClick={() => {
                if (locked) return;
                setDraft(todo.title);
                setError(false);
                setEditing(true);
              }}
              ref={editButton}
              type="button"
            >
              Edit
            </button>
            <button
              aria-disabled={locked}
              aria-label={`Delete ${todo.title}`}
              onClick={() => {
                if (!locked) void onAction({ type: 'delete', id: todo.id });
              }}
              type="button"
            >
              Delete
            </button>
          </div>
        </>
      )}
    </li>
  );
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
            {pending === 'load' ? 'Loading tasks…' : pending === 'save' ? 'Saving changes…' : null}
          </div>
        </header>
        {needsRecovery ? (
          <div className="todo-notice">
            <div role="alert">
              {accessProblem === 'lost' ? (
                <p>This browser can no longer access your saved list. You can start a new list.</p>
              ) : null}
              {accessProblem === 'changed' ? (
                <p>
                  This browser is using a different list. Open the current list to make changes.
                </p>
              ) : null}
              {failure ? <p>{failure}</p> : null}
            </div>
            <button
              aria-disabled={pending !== null}
              onClick={() => {
                if (pending) return;
                recoveryOrigin.current = recoveryButton.current;
                void load(accessProblem === 'lost');
              }}
              ref={recoveryButton}
              type="button"
            >
              {accessProblem === 'lost'
                ? 'Start a new list'
                : accessProblem === 'changed'
                  ? 'Open current list'
                  : todos
                    ? 'Refresh tasks'
                    : 'Retry'}
            </button>
          </div>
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
              <fieldset className="todo-filters">
                <legend>Filter tasks</legend>
                {(['All', 'Active', 'Completed'] as const).map((option) => (
                  <button
                    aria-pressed={filter === option}
                    aria-disabled={pending !== null}
                    key={option}
                    onClick={() => {
                      if (!pending) setFilter(option);
                    }}
                    type="button"
                  >
                    {option}
                  </button>
                ))}
              </fieldset>
              <p aria-live="polite" className="todo-summary">
                {visible.length} {filter === 'All' ? '' : `${filter.toLowerCase()} `}
                {visible.length === 1 ? 'task' : 'tasks'}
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
