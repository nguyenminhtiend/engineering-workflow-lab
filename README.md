# Engineering Workflow Lab

This milestone serves a responsive Hello World page and exercises the workflow from local development to a pull request, a Cloudflare preview, and production.

## Local development

Use Node.js 24 and pnpm 10.26.2. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL printed by Vite. The web app lives in `apps/web`.

| Command | What it does |
| --- | --- |
| `pnpm lint` | Runs Biome lint across the workspace |
| `pnpm typecheck` | Checks the app and its configuration with strict TypeScript |
| `pnpm build` | Builds with Vite and validates the deployable Cloudflare output |

GitHub Actions runs these three checks on PRs into `master`. Run them locally before requesting approval to open a PR.

## Deployment setup

The repository owner sets up GitHub and Cloudflare once.

1. Ensure the GitHub repository has a starter commit on `master` so the first feature PR has a base. Sign in with `gh auth login` if GitHub CLI needs access.
2. Enable Actions. If your GitHub plan supports branch protection, require a PR and the `validate` check once that check has appeared. [GitHub branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
3. In Cloudflare **Workers & Pages**, connect the GitHub repository with Workers Builds and authorize the Cloudflare GitHub app for this repository. Use the Cloudflare-managed build token. [Workers Builds Git integration](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/)
4. Set the following options in Workers Builds. Keep automatic dependency installation enabled so it uses the root pnpm lockfile.

| Workers Builds setting | Value |
| --- | --- |
| Worker name | `engineering-workflow-lab` to match `apps/web/cloudflare.config.ts` |
| Root directory | Repository root |
| Production branch | `master` |
| Build command | Leave blank |
| Deploy command | `pnpm --dir apps/web exec cf deploy` |
| Enable Preview Builds | On |
| Preview command | `pnpm --dir apps/web exec cf previews deploy` |

The Cloudflare commands build the app from `apps/web` and publish its static assets. A push to a feature branch triggers a preview. Open the preview URL from the PR or the Cloudflare dashboard and verify the Hello World page. After you merge the PR, Workers Builds deploys from `master` to the Worker's `workers.dev` URL. [Workers Builds settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## Linear and Claude Code

When you start using Linear, sign in to Claude Code and register the Linear MCP server.

```sh
claude mcp add --transport http linear https://mcp.linear.app/mcp
```

In Claude Code, run `/mcp` to authenticate. Connect Linear's GitHub integration to the repository and map PR events to your team's statuses. Invoke `/implement-issue <issue-id-or-url>` to start an issue. [Linear MCP](https://linear.app/docs/mcp) · [Linear GitHub integration](https://linear.app/docs/github)
