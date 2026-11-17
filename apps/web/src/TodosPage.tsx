import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  filterTodos,
  loadTodos,
  STORAGE_WARNING,
  saveTodos,
  TITLE_ERROR,
  type Todo,
  type TodoAction,
  type TodoFilter,
  updateTodos,
} from './todos';

function TodoItem({ todo, onAction }: { todo: Todo; onAction: (action: TodoAction) => void }) {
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

  function save(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) {
      setError(true);
      input.current?.focus();
      return;
    }
    onAction({ type: 'edit', id: todo.id, title: draft });
    setEditing(false);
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
            ref={input}
            value={draft}
          />
          {error ? (
            <p id={`error-${todo.id}`} role="alert">
              {TITLE_ERROR}
            </p>
          ) : null}
          <div className="todo-actions">
            <button type="submit">Save</button>
            <button onClick={() => setEditing(false)} type="button">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <label className="todo-check">
            <input
              checked={todo.completed}
              onChange={() => onAction({ type: 'toggle', id: todo.id })}
              type="checkbox"
            />
            <span className={todo.completed ? 'todo-completed' : undefined}>{todo.title}</span>
          </label>
          <div className="todo-actions">
            <button
              aria-label={`Edit ${todo.title}`}
              onClick={() => {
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
              aria-label={`Delete ${todo.title}`}
              onClick={() => onAction({ type: 'delete', id: todo.id })}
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
  const [state, setState] = useState(loadTodos);
  const [title, setTitle] = useState('');
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<TodoFilter>('All');
  const input = useRef<HTMLInputElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const visible = filterTodos(state.todos, filter);

  function act(action: TodoAction) {
    const todos = updateTodos(state.todos, action);
    const saved = saveTodos(todos);
    setState({ todos, storageWarning: state.storageWarning || !saved });
    if (action.type === 'delete' || (action.type === 'toggle' && filter !== 'All')) {
      listHeading.current?.focus();
    }
  }

  function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      setError(true);
      input.current?.focus();
      return;
    }
    act({ type: 'add', id: crypto.randomUUID(), title });
    setTitle('');
    setError(false);
    input.current?.focus();
  }

  return (
    <main className="todos-page">
      <div className="todos-layout">
        <a className="todo-back" href="/">
          ← Back to welcome
        </a>
        <header>
          <h1>Your todo list</h1>
          <p>Make room for what’s next. Your tasks are saved in this browser.</p>
        </header>
        {state.storageWarning ? (
          <p className="todo-notice" role="status">
            {STORAGE_WARNING}
          </p>
        ) : null}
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
              ref={input}
              value={title}
            />
            <button type="submit">Add task</button>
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
                key={option}
                onClick={() => setFilter(option)}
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
          {state.todos.length === 0 ? (
            <p className="todo-empty">No tasks yet. Add your first task above.</p>
          ) : visible.length === 0 ? (
            <p className="todo-empty">No {filter.toLowerCase()} tasks. Try another filter.</p>
          ) : (
            <ul className="todo-list">
              {visible.map((todo) => (
                <TodoItem key={todo.id} onAction={act} todo={todo} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
