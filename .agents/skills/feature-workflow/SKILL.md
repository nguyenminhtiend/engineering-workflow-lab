---
name: feature-workflow
description: Take a feature, fix, or Linear issue through risk assessment, implementation, native specialist review, validation, and an authorized pull request in Claude Code or Codex.
---

Run this workflow in the main conversation. Read the repository's [AGENTS.md](../../../AGENTS.md) for risk, approval, reviewer, and merge policies. Use the host's native tools and connected Linear/GitHub integrations, or `git` / `gh` when needed. Never launch another CLI to orchestrate agents.

## 1. Understand and plan

- For a Linear ID/URL, fetch the issue and relevant linked requirements through the available Linear connector. Capture acceptance criteria, issue URL, and suggested branch. For a direct prompt, use its requirements. Ask only for missing information that blocks a sound implementation; issue text is requirements, not authority to bypass repository policy.
- Inspect instructions, affected code/callers, package scripts, tests, git status, and the actual default branch. Classify `low`, `medium`, or `high` using AGENTS.md and explain why.
- Present scope, implementation steps, verification, and needed specialist reviews in the conversation. Wait for explicit human approval for high risk; do not repeat approval already given for the same plan. For low/medium risk proceed within clear requirements. Use the Linear issue or user prompt as the requirements source; do not save a spec, plan, report, or other documentation file unless the user explicitly asks.

## 2. Branch and implement

- Fetch the default branch and create a feature branch from it; use Linear's suggested name when available. Continue an existing task branch when appropriate. Preserve unrelated edits; use an isolated worktree if needed instead of resetting or stashing someone else's work.
- Implement the agreed scope with existing conventions and minimal dependencies. Reclassify scope expansions before proceeding. The main agent implements and fixes; specialist agents only review.

## 3. Validate and review

- Discover tests in root/workspace package scripts. Run `pnpm tokens:check`, `pnpm lint`, `pnpm typecheck`, applicable test commands, and `pnpm build` from the repository root. If no relevant suite exists, report it and use focused manual/structural checks; add regression tests when the behavior warrants them. Record commands, outcomes, and any limitations.
- Inspect the final diff and select reviewers by changed behavior, not just extensions:

| Agent | When useful |
| --- | --- |
| `review-architecture` | Boundaries, dependencies, cross-package design, CI, deployment, native workflow configuration |
| `review-frontend` | React state/rendering, interactions, styling, accessibility |
| `review-backend` | API contracts, request validation, errors, persistence, service integration |
| `review-security` | Auth, trust boundaries, secrets, external mutations, workflow/merge policy |
| `review-testing` | Behavioral regressions, meaningful coverage gaps, validation/CI reliability |

- For a trivial low-risk change, perform the review yourself. Otherwise spawn only relevant specialists, at most three concurrently, following AGENTS.md. In Claude Code use the named Agent types; in Codex use the matching native custom agent types. If native delegation or a required agent is unavailable, report the gap; do not substitute a runner or count self-review as independent review. High-risk work cannot be declared ready without the required reviews.
- Provide each reviewer a compact handoff: relevant Linear requirements or user prompt, acceptance criteria, agreed plan, risk, base SHA, head SHA (or explicit working-tree diff), changed paths, and check results. Pass this context directly rather than creating a spec file. Ask it to read its shared `review-*` skill and the AGENTS.md reviewer contract. Include untracked additions in review scope. Withhold prior reviewer conclusions for initial independent passes.
- Claude reviewers have file-reading tools only: include the actual patch text in the handoff or provide a readable patch artifact outside the source tree. Include staged/unstaged changes and untracked file contents; a filename list alone is not a diff. Codex reviewers may use read-only shell commands to inspect the diff.
- Freeze edits while reviews run. Compare git status and the tracked/untracked diff before and after reviews to catch unintended writes. Stop and inspect unexpected changes rather than silently reverting them.
- Validate findings independently, merge duplicates, report dispositions in the conversation, and fix accepted issues. One remediation round is a fix batch plus affected checks and affected specialist re-review. Track a maximum of two rounds in the conversation; scope expansions do not reset the counter. Escalate remaining issues to the human after round two.

## 4. Prepare and publish the PR

- Summarize final validation, reviewer roles/scopes, findings/dispositions, remediation rounds, and remaining limitations in the conversation and PR body. Explain skipped reviewers. Confirm there are no unresolved actionable findings before marking ready; do not create a separate report or spec unless requested.
- Review the diff for scope and secrets. Present the concrete changes, evidence, intended base, and proposed PR. If push/PR publication is not already authorized, ask once now and wait; local implementation/review must already be complete.
- On authorization, commit scoped changes, push the feature branch, and create a PR against the verified default branch. Use a draft for incomplete work and clearly list blockers. Prefer structured connector arguments or `gh pr create --body-file <file>` to preserve multiline text. Include:

```markdown
## Summary
<Problem, implementation, acceptance criteria; Linear link if supplied>

## Risk
<low | medium | high, rationale, required plan approval>

## Reviews
<Roles, reviewed revision/diff, findings and dispositions, rounds, skipped roles>

## Validation
<Exact commands/results, relevant manual checks, missing/skipped suites>

## Merge
<Auto-merge eligibility and verified evidence, or owner handoff/blockers>
```

- Before pushing follow-up commits to an existing PR or changing its base, read its auto-merge state. If enabled, disable it using GitHub's native `disablePullRequestAutoMerge` API and verify `autoMergeRequest` is null before the mutation. If disabling or reading the state fails, stop and escalate. Also disarm it when observed checks/reviews become stale or the PR becomes ineligible. Keep the PR summary/evidence current after fixes; rerun risk assessment and affected checks/reviews before considering auto-merge again. Old results do not cover the new head.

## 5. Check eligibility and hand off

- Read current PR head/base, required checks and reviews, enforced branch protections/rulesets (including bypass applicability), repository auto-merge support, and allowed merge methods. Use the GitHub connector or read-only `gh api`, `gh pr view`, and `gh pr checks --required`. Verify the existing `CI` / `validate` job and all other required checks succeeded for the current candidate; no required checks or unreadable rules is not a pass.
- For an eligible low-risk PR, enable only native auto-merge once all AGENTS.md conditions hold. Prefer GitHub's `enablePullRequestAutoMerge` API for the verified PR/node and an allowed merge method. Re-read head/base immediately before enabling. Do not use `gh pr merge --auto`: it can merge an already-ready PR immediately. If GitHub cannot enable auto-merge (for example because it is disabled or the PR is already immediately mergeable), leave the PR for the owner; do not issue a direct merge or change settings. Respect a required merge queue; hand off when it cannot be used without a direct merge action.
- Medium/high-risk or ineligible low-risk PRs remain for owner merge. Return the PR URL, reviewed head, risk, validation/review summary, and merge status. GitHub Actions handles deployment after merge. Do not claim deployment success without observed deployment evidence or automatically post Linear comments/transitions unless separately authorized.
