# Hello World milestone

Validate the workflow from a local change through a GitHub pull request, a Cloudflare preview, and a production release after the owner merges.

## Scope

- Set up one pnpm workspace app in `apps/web` using React, Vite, and strict TypeScript. Render a responsive Hello World page with semantic HTML and plain CSS.
- Pin Node 24 and pnpm 10.26.2. Provide root `dev`, `lint`, `typecheck`, and `build` commands. Use Biome for linting.
- Run a read-only GitHub Actions job named `validate` on PRs to `master`. Install from the frozen lockfile and run the root lint, type check, and build commands.
- Package the app as Workers Static Assets with the Cloudflare CLI and Vite plugin. Use Workers Builds for feature-branch previews. Use GitHub Actions for production releases after PRs merge into the default branch.
- Write the local and deployment instructions in `README.md`, the project conventions in `CLAUDE.md`, and the reusable Claude Code workflow in `.claude/skills/implement-issue/SKILL.md`.

## Workflow and acceptance

1. Use `feat/hello-world` for this milestone. Use the initial `master` commit as the PR base.
2. Verify a frozen install, Biome lint, strict type checking, and the Cloudflare build locally. Check the rendered page at mobile and desktop widths.
3. Present the results and wait for approval to push the feature branch and open the PR.
4. Verify that the PR check passes and the Cloudflare preview renders Hello World. After the owner merges, verify the production page.

For future issues, read the requirements using Linear MCP, inspect the repository, and request approval of the plan before saving a spec and implementing. Use the Linear-generated branch name when available. Run the relevant checks before requesting approval to open a PR linked to the issue. The GitHub and Cloudflare integrations handle Linear status changes and deployments.
