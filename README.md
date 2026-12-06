# Engineering Workflow Lab

The welcome page introduces the workflow from a Figma sketch to a Cloudflare preview. The lab exercises local development, pull requests, previews, and production deployments.

## Local development

Use Node.js 24 and pnpm 10.26.2. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL printed by Vite. The web app lives in `apps/web` and the API in `apps/api`.

| Command | What it does |
| --- | --- |
| `pnpm lint` | Runs Biome lint across the workspace |
| `pnpm typecheck` | Checks the apps and their configuration with strict TypeScript |
| `pnpm test` | Runs the Node test suites in `apps/web` and `apps/api` |
| `pnpm build` | Builds with Vite and validates the deployable Cloudflare output |

Every PR into `master` runs parallel formatting/lint/token validation, web and API type checks/tests/builds, dependency auditing, secret scanning and static security analysis. The always-reported `CI required` check fails if any validation job fails, is canceled or is skipped. CI also runs after pushes to `master`; documentation-only PRs are validated too.

## AI-assisted development

Use local Codex CLI signed in with your ChatGPT account. Claude Code reviews every non-draft PR in GitHub Actions (read-only); native Codex GitHub review remains optional. The **Approval gate** status combines deterministic risk, review findings and human approvals: LOW changes need none, MEDIUM one, HIGH two including a code owner. A human merges. See [AI review and approval gate](docs/ai-review.md).

Read the [development workflow guide](docs/development-workflow.md) for Codex/GitHub setup, Rulesets, review and correction, quality evaluation and deployment operations. [AGENTS.md](AGENTS.md) separates development guidance from native review rules. The optional `$feature-workflow` skill (or `/feature-workflow` in Claude Code) follows the same human-controlled process. Local reviewer adapters remain optional and do not configure native GitHub review.

## Design tokens

Edit the [token JSON](tokens/) and run `pnpm tokens:build`. Commit the generated `apps/web/src/tokens.css` with the source changes. CI runs `pnpm tokens:check` to catch invalid aliases and stale CSS.

After approval, run `pnpm --silent tokens:figma` and ask the Figma connector to sync its JSON output to the dedicated file. Update existing variables by collection and name to preserve their bindings. Apply variables from `Semantic Light` or `Semantic Dark` for the theme you’re designing. Both collections reference `Primitives`. [Figma Design Tokens](https://www.figma.com/design/2bnyuEDXFUSLGEiWl8YUsi)

## Deployment setup

The **Deploy web** GitHub Actions workflow publishes the `engineering-workflow-lab` Worker after a PR merges into the repository's default branch. The deployment step prints the `workers.dev` URL. **Deploy API** publishes the API Worker after a push to the default branch. Each deploy runs only when its app folder, a shared root file other than `biome.json`, or its own workflow file changes.

1. Enable GitHub Actions and configure the [recommended Ruleset](docs/development-workflow.md#github-rulesets-and-human-ownership), requiring `CI required` and `Approval gate`; import [`.github/rulesets/protect-master.json`](.github/rulesets/protect-master.json) as described in the [AI review guide](docs/ai-review.md#one-time-setup). Enforcement is a manual prerequisite.
2. Enable a `workers.dev` subdomain and create an API token using the **Edit Cloudflare Workers** template. Scope the token to the account that will host the Worker. [Workers subdomains](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) · [Cloudflare API token setup](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/#1-create-an-api-token)
3. Under **Settings → Secrets and variables → Actions** in the GitHub repository, add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as repository secrets. [GitHub Actions secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)

### Cloudflare previews

After approving isolated preview bindings and any required resources, connect the Worker to this repository in Workers Builds and use the Cloudflare-managed build token. Keep automatic dependency installation enabled so it uses the root pnpm lockfile. [Workers Builds Git integration](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/)

| Workers Builds setting | Value |
| --- | --- |
| Worker name | `engineering-workflow-lab` to match `apps/web/cloudflare.config.ts` |
| Root directory | Repository root |
| Production branch | GitHub default branch |
| Build command | Leave blank |
| Deploy command | `pnpm --dir apps/web exec cf workers versions create` |
| Enable Preview Builds | On |
| Preview command | `pnpm --dir apps/web exec cf previews deploy` |

The Workers Builds deploy command uploads a version without activating it so GitHub Actions controls the live production deployment. A push to a configured feature branch triggers a preview. The table is a setup recommendation, not evidence that the integration is enabled. Verify preview API and D1 bindings are isolated from production before enabling it; see the workflow guide. Open the preview URL from the PR or the Cloudflare dashboard to verify the welcome page. [Workers Builds settings](https://developers.cloudflare.com/workers/ci-cd/builds/) · [Cloudflare CLI commands](https://developers.cloudflare.com/cf/projects/)

## Linear and Claude Code

When you start using Linear, sign in to Claude Code and register the Linear MCP server.

```sh
claude mcp add --transport http linear https://mcp.linear.app/mcp
```

In Claude Code, run `/mcp` to authenticate. In Codex, use the Linear connector when available. Invoke `/implement-issue <issue-id-or-url>` in Claude Code or `$feature-workflow` in Codex to start an issue. [Linear MCP](https://linear.app/docs/mcp) · [Linear GitHub integration](https://linear.app/docs/github)
