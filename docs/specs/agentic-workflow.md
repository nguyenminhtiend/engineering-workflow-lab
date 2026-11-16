# Agentic development workflow

## Approved v1 scope

- Accept a direct prompt or a Linear issue through a shared Claude Code and Codex skill. Save the approved plan and implement on a feature branch.
- Use a local Node runner, a YAML policy, and git-ignored JSON checkpoints. Default to Claude Code for implementation and Codex for review. Support swapping their roles.
- Verify with the existing pnpm checks, offer explicit draft PR publication, and route fresh reviews by risk and changed paths. Report whether the PR is ready for an owner merge.
- Test the full sequence with fixtures, including merge, deployment, smoke tests, and Linear completion. Live publishing requires authorization. Live merges are owned by the repository owner.

## Run it locally

Use Node 24, `pnpm install --frozen-lockfile`, and recent Claude Code and Codex CLIs with a saved CLI login for each agent used. Use `gh auth login` for real draft PR publication. The interactive agent reads Linear through its connector. The local runner uses the approved brief.

```sh
pnpm workflow --dry-run
pnpm test:workflow
```

The dry run uses fixtures for Git, agents, CI, GitHub, Cloudflare, and Linear. `complete` means the simulated smoke check and issue transition ran.

Once this setup is on the default branch, use `/feature-workflow` in Claude Code or `$feature-workflow` in Codex. Start from a clean worktree at the fetched `origin/master` commit. Put the approved brief in `.workflow/runtime/brief.json` or outside the repository.

```json
{
  "title": "Add a welcome message",
  "requirements": "Show a welcome message on the home page.",
  "plan": "Update the web app and check the rendered message.",
  "intent": "feature",
  "issue": { "id": "LAB-1", "url": "https://linear.app/example/issue/LAB-1" },
  "branch": "feat/lab-1-welcome"
}
```

For direct requests, omit `issue`. `branch` is optional. Set `intent` to `docs`, `minor`, `feature`, `sensitive`, or `unknown`. Use the issue's suggested branch when one is available.

```sh
pnpm workflow --start .workflow/runtime/brief.json
# To swap agents, add --implementer codex --reviewer claude to --start.

# After the push and draft PR are authorized
pnpm workflow --resume <run-id> --publish

# To refresh CI and approvals, or after committing local fixes
pnpm workflow --resume <run-id>
```

The runner prints the run ID and writes checkpoints in `.workflow/runtime/`. Keep the run in the same worktree. After an interruption, inspect any edits, then either commit them or remove the incomplete edits before resuming. If a terminated process left a lock file, verify that its PID is inactive before deleting the lock.

Exit code `2` means the report has blockers, including a draft awaiting publication or pending CI. Exit code `1` means a step failed. Use the run ID to resume after addressing the cause. `--publish` authorizes branch publication for the invocation, including commits from its automated fix attempts. A later invocation uses its own authorization.

## Policy and live activation

`.workflow/policy.yaml` sets the required checks, routing, approval levels, and retry limit. Runs use the policy and reviewer skills from their base commit. Reviews are isolated CLI invocations using the patch and approved brief. Recheck the reported SHA against the PR head when handing off a ready draft to the repository owner.

The GitHub evidence check uses the authenticated account to read the PR's review history and approver repository permissions. Configure a separate write-capable reviewer for R2, R3, or unknown risk. The PR author and publishing account are excluded from the approval gate.

Before activating unattended merge, protect the default branch on a supported GitHub plan, require CI and a trusted policy check controlled independently of the candidate branch, and verify enforcement against stale and missing evidence. For deployment-based Linear completion, record the exact SHA deployed by `Deploy web`, configure its production smoke test, and map Linear's PR merge automation to an intermediate status. Enable the Done transition after deployment and smoke verification for the change.
