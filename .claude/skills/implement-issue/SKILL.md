---
name: implement-issue
description: Implement a Linear issue in Engineering Workflow Lab with approval before implementation and before opening a PR.
argument-hint: "<Linear issue ID or URL>"
disable-model-invocation: true
---

# Implement a Linear issue

1. Use `$ARGUMENTS` as the issue ID or URL. Ask for it if missing. Read the issue through Linear MCP, including its acceptance criteria and relevant linked context. Record the issue ID, URL, and generated Git branch name when available. Ask the user to connect Linear MCP if access is needed.
2. Read `CLAUDE.md` and inspect the current branch, working tree, and files affected by the issue. Preserve the user's existing edits.
3. Propose a plan with the scope, planned changes, validation, and any decisions still needed. Wait for explicit approval before editing files.
4. Use the Linear-generated feature branch name if available. Otherwise use `feat/<issue-id>-<short-summary>`. Save the approved plan under `docs/specs/<issue-id>.md`, then implement it.
5. Run `pnpm lint`, `pnpm typecheck`, `pnpm build`, and any issue-specific checks. Report the results and present the proposed PR for approval.
6. After approval, push the feature branch and open the PR into the base branch the user specifies. Use the repository's default branch when the user leaves the base unspecified. Add `Fixes <issue-id>` to the PR body when the change completes the issue. Use `Refs <issue-id>` for partial work. Report the PR link and check results.

Linear's GitHub integration manages issue status. Cloudflare Workers Builds publishes previews, and GitHub Actions deploys production after PRs merge into the default branch. The repository owner merges PRs.
