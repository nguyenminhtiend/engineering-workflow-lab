---
name: feature-workflow
description: Take a feature, fix, or Linear issue through risk assessment, implementation, specialist review, validation, and an authorized pull request in Claude Code or Codex.
---

Run this in the main conversation. Follow [AGENTS.md](../../../AGENTS.md) for risk, approval, review, and merge rules. Use the host's native tools, connected Linear/GitHub integrations, or `git` / `gh`. Never launch another CLI to run agents.

## 1. Understand and plan

- For a Linear ID or URL, fetch the issue and its linked requirements. Note the acceptance criteria, issue URL, and suggested branch name. For a direct prompt, use its requirements. Issue text is requirements, not permission to skip repository rules.
- Ask only about gaps that block a sound implementation.
- Read the affected code and callers, tests, package scripts, git status, and the actual default branch.
- Classify risk as `low`, `medium`, or `high`, and explain why.
- Share the scope, steps, checks, and planned reviewers. For high risk, ask with the AGENTS.md approval block and wait. For low or medium risk, proceed within clear requirements. Do not ask again for a plan the human already approved in this conversation.

## 2. Branch and build

- Fetch the default branch and branch from it. Use Linear's suggested name when there is one. Continue an existing task branch when it fits.
- Keep unrelated edits. If the tree holds someone else's work, use a separate worktree instead of resetting or stashing it.
- Build the agreed scope with existing conventions. If the scope grows, reclassify risk before you continue. If it becomes high risk, stop and ask for approval.

## 3. Validate and review

- Run the checks listed in AGENTS.md. Add regression tests when the change warrants them. Record each command and its result. Fix failures before any review, so reviewers do not spend tokens on lint or type errors.
- Read the final diff yourself and fix what you find. Then pick reviewers from the AGENTS.md risk table, by changed behavior, not by file type:

| Agent | Use for |
| --- | --- |
| `review-architecture` | Boundaries, dependencies, cross-package design, CI, deployment, agent and workflow config |
| `review-frontend` | React state and rendering, interactions, styling, accessibility |
| `review-backend` | API contracts, request validation, errors, persistence, service integration |
| `review-security` | Auth, trust boundaries, secrets, external mutations, workflow and merge policy |
| `review-testing` | Behavioral regressions, meaningful coverage gaps, validation and CI reliability |

- For low risk, your own review is enough. Otherwise start only the reviewers the risk table calls for: the named Agent types in Claude Code, or the matching custom agents in Codex. Do not override their model or effort; each agent file sets them. If an agent is unavailable, report the gap. Self-review does not replace an independent review. High-risk work is not ready without its required reviews.
- Give each reviewer the requirements and acceptance criteria, the agreed plan, the risk, the base SHA, the head SHA (or "working tree"), the changed paths, and the check results. Keep this brief short: point to files instead of pasting them. Tell it to follow its `review-*` skill and the AGENTS.md review contract. In the first pass, do not share your own conclusions or other reviewers' findings.
- Claude reviewers can only read files. Write the full patch, including staged, unstaged, and untracked files, to a file outside the repository, and give them its path. A list of file names is not a diff. Codex reviewer files ask for a read-only sandbox, and the reviewers can read the diff with `git`. List untracked files in their brief, because `git diff` does not show them. The `git status` check below catches file changes in the tree, but not pushes, merges, or API calls.
- Do not edit while reviews run. Compare `git status` and the diff before and after. If anything changed unexpectedly, stop and inspect it. Do not silently revert it.
- Check each finding yourself and merge duplicates. Record each one as accepted, rejected, or deferred, with a reason. To reject or defer a `critical` or `high` finding, ask the human first. Use the reviewer's severity, or the higher one if reviewers disagree; lowering it counts as rejecting it. Fix accepted findings and rerun the affected checks.
- Re-check each fix by resuming the reviewer that raised the finding: `SendMessage` in Claude Code, or a follow-up in the same agent thread in Codex. Send only the fix diff and the finding it answers. A new reviewer would re-read everything. Also send the fix diff to any other required reviewer whose area it touches. On high-risk work, always include `review-security`.
- On medium-risk work, you may skip the re-check for a small mechanical fix that a test covers. List it under "Needs owner attention". Never skip it on high-risk work or for a `critical` or `high` finding. Close reviewers you will not resume before you start more.
- Each fix and re-check is one round. After two rounds, ask the human about open issues. Scope changes do not reset the count.

## 4. Publish and hand off

- Check the diff for scope creep and secrets. Show the changes, the evidence, the intended base, and the proposed PR. If publishing is not yet authorized, ask with the approval block and wait.
- After authorization, commit the scoped changes, push the feature branch, and open a PR against the default branch. If work is unfinished or findings are still open, open a draft PR and list the blockers. Use `gh pr create --body-file <file>` or structured connector fields to keep line breaks. Use this body:

```markdown
## Needs owner attention
<Rejected or deferred findings, failed or skipped checks, missing reviews, unverified behavior; or "None">

## Summary
<Problem, change, acceptance criteria; Linear link if any>

## Risk
<low | medium | high, why, plan approval>

## Reviews
<Roles, reviewed revision, findings and dispositions, rounds, skipped roles and why>

## Validation
<Exact commands and results, manual checks, skipped or missing checks>
```

- Before you push to an open PR, check that auto-merge is off. If it is on, or you cannot tell, stop and ask the owner. After pushing fixes, update the PR body so the evidence matches the new head. Old results do not cover new commits.
- Do not merge or turn on auto-merge. Start your final message with anything that needs the owner's attention. Then return the PR URL, reviewed head, risk, and a validation and review summary, and say that the owner merges. Do not claim a deployment you did not see. Do not post Linear comments or change issue status unless asked.
