# Engineering Workflow Lab

The welcome page introduces the workflow from a Figma sketch to a Cloudflare preview. The lab exercises local development, pull requests, previews, and production deployments.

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

GitHub Actions runs these checks and `pnpm tokens:check` in the `validate` job on PRs into `master`. The app packages do not currently define automated test suites.

## Agentic development

Use `/feature-workflow <request or Linear issue>` in Claude Code or `$feature-workflow <request or Linear issue>` in Codex. Both use the same skill and specialist instructions; native adapters provide architecture, frontend, backend, security, and testing reviewers. The main agent implements, validates, and fixes findings, using at most three independent reviewers concurrently and no custom runner.

Requirements come from Linear or the current prompt. Keep plans and review evidence in the conversation and PR; save documentation only when explicitly requested. High-risk plans need approval before implementation. Publication requires authorization after local validation. Eligible low-risk PRs can use native GitHub auto-merge only with verified protections and passing required checks; all other PRs go to the owner for merge. Auto-merge is currently unavailable in this repository.

## Design tokens

Edit the [token JSON](tokens/) and run `pnpm tokens:build`. Commit the generated `apps/web/src/tokens.css` with the source changes. CI runs `pnpm tokens:check` to catch invalid aliases and stale CSS.

After approval, run `pnpm --silent tokens:figma` and ask the Figma connector to sync its JSON output to the dedicated file. Update existing variables by collection and name to preserve their bindings. Apply variables from `Semantic Light` or `Semantic Dark` for the theme you’re designing. Both collections reference `Primitives`. [Figma Design Tokens](https://www.figma.com/design/2bnyuEDXFUSLGEiWl8YUsi)

## Deployment setup

The **Deploy web** GitHub Actions workflow publishes the `engineering-workflow-lab` Worker after a PR merges into the repository's default branch. The deployment step prints the `workers.dev` URL.

1. Enable GitHub Actions. If your GitHub plan supports branch protection, require a PR and the `validate` check once that check has appeared. [GitHub branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
2. Enable a `workers.dev` subdomain and create an API token using the **Edit Cloudflare Workers** template. Scope the token to the account that will host the Worker. [Workers subdomains](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) · [Cloudflare API token setup](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/#1-create-an-api-token)
3. Under **Settings → Secrets and variables → Actions** in the GitHub repository, add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as repository secrets. [GitHub Actions secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)

### Cloudflare previews

For branch previews, connect the Worker to this repository in Workers Builds and use the Cloudflare-managed build token. Keep automatic dependency installation enabled so it uses the root pnpm lockfile. [Workers Builds Git integration](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/)

| Workers Builds setting | Value |
| --- | --- |
| Worker name | `engineering-workflow-lab` to match `apps/web/cloudflare.config.ts` |
| Root directory | Repository root |
| Production branch | GitHub default branch |
| Build command | Leave blank |
| Deploy command | `pnpm --dir apps/web exec cf workers versions create` |
| Enable Preview Builds | On |
| Preview command | `pnpm --dir apps/web exec cf previews deploy` |

The Workers Builds deploy command uploads a version without activating it so GitHub Actions controls the live production deployment. A push to a feature branch triggers a preview. Open the preview URL from the PR or the Cloudflare dashboard to verify the welcome page. [Workers Builds settings](https://developers.cloudflare.com/workers/ci-cd/builds/) · [Cloudflare CLI commands](https://developers.cloudflare.com/cf/projects/)

## Linear and Claude Code

When you start using Linear, sign in to Claude Code and register the Linear MCP server.

```sh
claude mcp add --transport http linear https://mcp.linear.app/mcp
```

In Claude Code, run `/mcp` to authenticate. In Codex, use the Linear connector when available. Invoke `/implement-issue <issue-id-or-url>` in Claude Code or `$feature-workflow` in Codex to start an issue. [Linear MCP](https://linear.app/docs/mcp) · [Linear GitHub integration](https://linear.app/docs/github)
