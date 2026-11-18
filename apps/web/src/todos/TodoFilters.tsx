import { TODO_FILTERS, type TodoFilter } from './todos.ts';

export function TodoFilters({
  busy,
  filter,
  onChange,
}: {
  busy: boolean;
  filter: TodoFilter;
  onChange: (filter: TodoFilter) => void;
}) {
  return (
    <fieldset className="todo-filters">
      <legend>Filter tasks</legend>
      {TODO_FILTERS.map((option) => (
        <button
          aria-pressed={filter === option}
          aria-disabled={busy}
          key={option}
          onClick={() => {
            if (!busy) onChange(option);
          }}
          type="button"
        >
          {option}
        </button>
      ))}
    </fieldset>
  );
}
