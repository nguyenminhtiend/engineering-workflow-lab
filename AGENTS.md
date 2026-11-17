# Project conventions

- `apps/web` is the React web app, served by a Cloudflare Worker. It uses plain CSS and generated design tokens. Its Worker forwards `/api/*` to `apps/api`.
- `apps/api` is a standalone Hono API on its own Cloudflare Worker.
- Use pnpm from the repository root, strict TypeScript, and Biome for linting.
- Keep changes scoped to the request. Use existing tooling. Add dependencies only when the task needs them.
- Use the Linear-generated feature branch when one exists.
- Do not create spec, plan, report, or other documentation files unless the user asks.
