# Project conventions

- Keep the web app in `apps/web`. Use pnpm from the repository root, strict TypeScript, React, and plain CSS. Keep application logic in the frontend and use Biome for linting.
- Keep changes scoped to the approved plan. Prefer the existing tooling and add dependencies only when the task needs them. Use the Linear-generated feature branch when available.

## Development workflow

Use `feature-workflow` for an agentic workflow run from a Linear issue or direct request. Approve the plan before implementation and record it in `docs/specs/`. Verify locally before authorizing feature branch publication.

The repository owner handles live merges. GitHub Actions deploys to Cloudflare Workers after a PR merges into the default branch. See the [workflow guide](docs/specs/agentic-workflow.md) for commands and setup.
