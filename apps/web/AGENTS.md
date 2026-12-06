# Web development

- Keep API/storage access in `src/todos/todo-api.ts`, state coordination in `useTodoList.ts`, pure todo operations in `todos.ts`, and UI in components.
- `pnpm --dir apps/web test` covers helpers and Worker-to-API routing; UI changes also need appropriate browser checks for loading/error states, keyboard use and narrow layouts.

## Code Review Rules

- List credentials stay in the existing browser storage and Authorization header, never URLs or logs. Preserve Web Locks/access-change checks and recovery behavior: a stale tab must not silently create a replacement list or write to a different list.
- Reflect confirmed server state after writes; preserve failure/retry handling and operation serialization so stale responses cannot overwrite newer state. Legacy browser tasks must not be silently imported or destroyed.
- Preserve `/api/*` service-binding routing and error responses, including unknown API routes; static assets and direct `/todos` navigation use SPA handling. The web app must keep using same-origin API calls.
