# API development

- Keep routes/HTTP validation in `lists.ts` and `validation.ts`, credentials in `credentials.ts`, and bound D1 queries in `storage.ts`.
- Use local Miniflare/D1 in tests. `pnpm --dir apps/api test` includes migrations, ownership isolation, atomic updates and persistence across runtime restarts. Never run `db:prepare` during PR validation; it can create/migrate a remote database.

## Code Review Rules

- An authenticated credential must match the requested list before task access; task queries must also constrain `list_id`. A valid credential for another list must never read or mutate a task. Anonymous list creation is intentional.
- Preserve one-statement updates for title/completion and explicit completion assignment so retries do not toggle state. Multi-write changes need transaction/failure handling; bound parameters must remain data.
- Raw credentials are returned only at list creation, stored only as hashes on the server, and excluded from logs. Preserve `no-store`, bounded JSON input, error/status contracts and non-disclosure of storage internals. Schema changes must support the deployed Worker during rollout and rollback.
