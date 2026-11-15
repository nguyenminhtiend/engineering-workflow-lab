# Project conventions

- Keep the web app in `apps/web`. Use pnpm from the repository root, strict TypeScript, React, and plain CSS. Keep application logic in the frontend and use Biome for linting.
- Keep changes scoped to the approved spec. Prefer the existing tooling and add dependencies only when the task needs them.

## Development workflow

1. For a Linear issue, invoke `/implement-issue <issue-id-or-url>`. Retrieve the requirements via Linear MCP and inspect the repository.
2. Propose the plan and wait for approval. Use the Linear-generated feature branch name when available and save the approved plan under `docs/specs/` before implementing.
3. Run `pnpm lint`, `pnpm typecheck`, `pnpm build`, and any checks specific to the change. Report the results and get approval before pushing the feature branch and opening a PR.
4. Push only feature branches. The repository owner merges PRs. Linear's GitHub integration manages issue status. Cloudflare Workers Builds publishes previews, and GitHub Actions deploys production after PRs merge into the default branch.
