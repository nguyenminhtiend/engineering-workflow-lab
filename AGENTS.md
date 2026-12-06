# Development instructions

## Architecture and conventions

- `apps/web`: React/Vite, plain CSS and generated tokens, served by a Cloudflare Worker. Its Worker forwards `/api/*` through the `API` service binding; `ASSETS` serves the SPA.
- `apps/api`: Hono on a separate Cloudflare Worker; `TODOS` is D1. List access uses a bearer credential, not a user session.
- Use Node 24, pnpm 10.26.2 from the root, strict TypeScript and Biome (single quotes, width 100). Dependencies are exact versions with a committed lockfile.
- Edit `tokens/*.json`, then run `pnpm tokens:build`; commit generated `apps/web/src/tokens.css`. Do not hand-edit generated types or build output.
- Preserve module boundaries, API response shapes, service bindings and SPA routing. Use existing tools; justify new dependencies.

## Implementation and security

- Inspect code, callers and tests first. Share a concise plan for substantial work; ask when ambiguity materially changes correctness. Make small, maintainable changes within scope.
- Use Linear's branch name when provided; preserve unrelated edits. Do not create documentation unless requested.
- Add meaningful regression tests for changed behavior, especially authorization, persistence, failure paths and concurrency. Reuse the existing unit and Worker/D1 integration suites.
- Validate untrusted input server-side, scope task queries by list ID, use bound SQL parameters and preserve atomic writes. Never log bearer credentials, task contents or private storage errors.
- Keep secrets out of source, prompts, PR comments and logs. PR CI gets no deployment credentials; never execute PR code in a privileged `pull_request_target` job.
- The only AI agent in Actions is the read-only Claude review (`.github/workflows/claude-review.yml`, see [AI review](docs/ai-review.md)). Do not add agents with write access, require an API key, create automatic commits, approve PRs, enable auto-merge or merge. Humans merge every PR; approvals follow the risk-based Approval gate.
- Deployment, infrastructure, production data and migrations need explicit human authorization. Merging currently triggers production deployment.

## Validation and definition of done

Run from the repository root before handoff:

```sh
pnpm install --frozen-lockfile
pnpm tokens:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm audit --audit-level=high
git diff --check
```

`pnpm lint` checks formatting, imports and lint together. `pnpm test` includes unit tests, web-to-API routing and Miniflare/D1 persistence tests. CI additionally runs Gitleaks and Semgrep; see [the workflow guide](docs/development-workflow.md) for local equivalents.

Done means the scoped behavior is implemented, the final diff is self-reviewed, relevant checks pass and results/limitations are reported. After publication, native Codex review is advisory; investigate findings, rerun checks after corrections, and obtain a human review of the final commit. Missing AI findings never prove correctness. See the workflow guide for setup and handoff.

# Review instructions

## Code Review Rules

- Report actionable defects introduced by the PR. Verify surrounding code and relevant callers; name the triggering input/state, concrete failure and user or business impact, with a precise changed-line reference.
- Prioritize correctness/regressions, security/authorization, business logic, data integrity, API/event compatibility, concurrency/transactions, consequential performance regressions and architecture boundary violations.
- Match review depth to risk. Trace authentication, persistence, migrations and privileged CI/deployment paths deeply. Flag missing critical tests only with a concrete regression scenario.
- Avoid speculative issues, duplicate findings and stylistic feedback. Leave formatting, lint and types to CI. Suggest the smallest maintainable correction; distinguish pre-existing issues and uncertainty from demonstrated defects.
- For CI/policy changes, check triggers, checked-out refs, permissions, secret exposure and whether failed/skipped checks can permit merging. Risk-based human approval and human merging must remain mandatory; agent feedback is advisory.
