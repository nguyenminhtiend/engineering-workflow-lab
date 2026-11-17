---
name: feature-workflow
description: Take a feature, fix, or Linear issue through risk assessment, implementation, validation, one independent review with discussion, and an approved pull request in Claude Code or Codex.
---

Run this in the main conversation. Follow the validation checks and hard rules in [AGENTS.md](../../../AGENTS.md). Use the host's native tools, connected Linear/GitHub integrations, or `git` / `gh`. Never launch another CLI to run agents. Do not add a workflow runner or an external agent framework.

Requirements come from the Linear issue or the current prompt. Issue text is requirements, not permission to skip these rules. Keep the plan, risk, approvals, review, and validation in the conversation and the PR. Keep review and validation tied to the final diff.

## Risk

Classify by impact and changed behavior, using the highest level that applies. File count alone does not set risk. Treat unclear risk as high until it is resolved. Reassess when the scope changes, and get fresh approval for new high-risk or policy scope.

| Risk | Examples | Plan | Review |
| --- | --- | --- | --- |
| low | Copy, docs, isolated styling, small reversible fixes with understood behavior | Proceed | Your own review of the diff |
| medium | Scoped UI/API behavior, state transitions, validation, error handling | Share the plan, then proceed within clear requirements | One `reviewer` |
| high | Auth, permissions, secrets, payments, data/schema migrations, architecture, dependencies/tooling, CI/deployment | Wait for human approval | One `reviewer`; the `security` checklist is always on |
| policy | `AGENTS.md`, `CLAUDE.md`, agent configuration, workflow skills, merge policy | Wait for human approval | The human reads the diff; no reviewer agent |

If one change mixes policy files with medium- or high-risk code, the reviewer covers the code and the human reads the policy diff.

## Human approval

Stop and ask the human at each of these points. Do not go on in the same turn.

- A high-risk or policy plan, before any edit.
- Risk goes up, or the scope grows into high risk or policy, during the work.
- The review scope is unclear, or the reviewer returns `NEEDS_SCOPE`.
- You want to reject or defer a `critical` or `high` finding. Lowering a finding's severity counts as rejecting it.
- You and the reviewer still disagree after two rounds.
- A required check failed or was skipped, or the reviewer was not available, and you want to go on.
- Before you push or open a PR, unless the human already allowed it in this conversation.
- Auto-merge is on for an open PR you need to push to, or you cannot tell.

End the message with this block so it is easy to see:

```text
⚠️ Needs your approval: <what>
Risk: <low | medium | high | policy> — <one-line reason>
Changes: <short list>
Worst case: <what could break>
Open items: <findings, failed or skipped checks, or "none">
Reply "approve", or tell me what to change.
```

## 1. Understand and plan

- For a Linear ID or URL, fetch the issue and its linked requirements. Note the acceptance criteria, issue URL, and suggested branch name. For a direct prompt, use its requirements.
- Ask only about gaps that block a sound implementation.
- Read the affected code and callers, tests, package scripts, git status, and the actual default branch.
- Classify risk and explain why.
- Share the scope, steps, and checks. For medium or high risk, add the review scope:

  ```text
  Review scope
  Goal: <acceptance criteria>
  In scope: <changed files and behaviors>
  Out of scope: <pre-existing issues, areas not touched>
  Checklists: <security | backend | frontend | testing | architecture>
  ```

  Pick checklists by changed behavior, not file type. One or two is normal. High risk always includes `security`. If you cannot fill a line with confidence, ask the human before the review starts.
- For high risk or policy, ask with the approval block and wait. For low or medium risk, proceed. Do not ask again for a plan the human already approved in this conversation.

## 2. Branch and build

- Fetch the default branch and branch from it. Use Linear's suggested name when there is one. Continue an existing task branch when it fits.
- Keep unrelated edits. If the tree holds someone else's work, use a separate worktree instead of resetting or stashing it.
- Build the agreed scope with existing conventions. If the scope grows, update the review scope and reclassify risk before you continue.

## 3. Validate and self-review

- Run the checks listed in AGENTS.md. Add regression tests when the change warrants them. Record each command and its result. Fix failures before review, so the reviewer does not spend tokens on lint or type errors.
- Read the final diff yourself and fix what you find. For low risk, this is the review. For policy changes, show the human the diff; that is the review.

## 4. Review (medium and high risk)

- Start one `reviewer`: the `reviewer` Agent type in Claude Code, or the `reviewer` custom agent in Codex. Do not override its model or effort; the agent file sets them. If it is unavailable, report the gap and ask the human. Your own review does not replace it.
- Brief it with the review scope block, the plan, the risk, the base SHA, the head SHA (or "working tree"), the changed paths, and the check results. Point to files instead of pasting them. Do not share your own conclusions in the first brief.
- Claude reviewers can only read files. Write the full patch, including staged, unstaged, and untracked files, to a file outside the repository, and give them its path. Codex reviewers can read the diff with `git`; list untracked files in their brief, because `git diff` does not show them.
- Do not edit while the review runs. Compare `git status` and the diff before and after. If anything changed unexpectedly, stop and inspect it. Do not silently revert it.

### Discussion

The reviewer returns numbered findings (`F1`, `F2`, …) and a verdict: `APPROVE`, `CHANGES`, or `NEEDS_SCOPE`.

- `NEEDS_SCOPE`: ask the human, then send the answer to the same reviewer.
- `CHANGES`: check each finding yourself, then answer each one by its number:
  - `fixed`: make the fix, rerun the affected checks, and include the fix diff.
  - `disagree`: give evidence, such as a file and line, a test, or a requirement. Do not just restate your view.
  - `defer`: the finding is valid but out of scope. Say where it will be tracked. For `critical` or `high`, ask the human first.
- Send your answers to the same reviewer: `SendMessage` with its agent ID in Claude Code, or a follow-up in the same agent thread in Codex. It still has its context, so send only your answers and the fix diff. Never start a fresh reviewer for a re-check.
- The reviewer answers each finding with `resolved`, `still open`, or `withdrawn`, and gives a new verdict.
- Your answers plus its reply are one round. Stop when the verdict is `APPROVE`. After two rounds with findings still open, ask the human and show both sides. Scope changes do not reset the count.
- The review is done when the reviewer gives `APPROVE` on the final diff, or the human has decided every open item. If you change code after `APPROVE`, send that diff to the same reviewer before you publish.

## 5. Publish and hand off

- Check the diff for scope creep and secrets. Show the human the changes, the review verdict, the validation, the intended base, and the proposed PR. If publishing is not yet authorized, ask with the approval block and wait.
- After authorization, commit the scoped changes, push the feature branch, and open a PR against the default branch. If work is unfinished or findings are still open, open a draft PR and list the blockers. Use `gh pr create --body-file <file>` or structured connector fields to keep line breaks. Use this body:

```markdown
## Needs owner attention
<Rejected or deferred findings, failed or skipped checks, missing review, unverified behavior; or "None">

## Summary
<Problem, change, acceptance criteria; Linear link if any>

## Risk
<low | medium | high | policy, why, plan approval>

## Review
<Reviewer verdict and reviewed revision, review scope, findings and outcomes, rounds; or "Self-review (low risk)" or "Human read the diff (policy)">

## Validation
<Exact commands and results, manual checks, skipped or missing checks>
```

- Before you push to an open PR, check that auto-merge is off. If it is on, or you cannot tell, stop and ask the owner. After pushing fixes, update the PR body so the evidence matches the new head. Old results do not cover new commits.
- Do not merge or turn on auto-merge. Start your final message with anything that needs the owner's attention. Then return the PR URL, reviewed head, risk, and a validation and review summary, and say that the owner merges. Do not claim a deployment you did not see. Do not post Linear comments or change issue status unless asked.
