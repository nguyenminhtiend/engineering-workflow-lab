import { type FormEvent, useEffect, useRef, useState } from 'react';
import { TITLE_ERROR, type Todo, type TodoAction } from './todos.ts';

export function TodoItem({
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
