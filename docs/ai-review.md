# AI-assisted PR review and approval gate

Claude Code reviews every non-draft PR into `master` in GitHub Actions. A deterministic gate turns its result, the change's risk and human approvals into one required status. Claude can find problems and raise risk. It cannot approve, lower risk, change code or merge. Humans merge every PR.

The demo workflow uses `claude-sonnet-5-5` for both the main review and verification subagents. The workflow forces the subagent model so agent definitions cannot override the selected model. Review depth and human approval requirements still follow the PR's risk level.

## How it works

| Workflow (`.github/workflows/`) | Runs on | Does |
| --- | --- | --- |
| `claude-review.yml` · **Claude review** | PR opened, pushed, reopened or marked ready. Skips drafts and forks. | Job **Claude review** computes risk, writes the diffs and lists earlier findings. It then runs `anthropics/claude-code-action` read-only, which returns JSON matching a fixed schema. Job **Publish Claude review** holds no Claude credential. It posts one PR review on the reviewed commit: a summary plus inline comments. It also resolves the threads of findings Claude verified as fixed. A review that could not run is published as an execution failure, never as findings. |
| `approval-gate.yml` · **Approval gate** | PR changes, a Claude review completing, an `/accept` comment, and review events via the trigger | Sets the `Approval gate` commit status on the PR's head commit. |
| `approval-gate-trigger.yml` · **Approval gate trigger** | Review submitted, edited or dismissed | Nothing. It has no permissions; its completion starts the gate from the default branch. |

The logic lives in `scripts/policy/`:

- `risk.mjs` holds the risk rules.
- `review.mjs` holds the review schema, the finding state and publishing.
- `gate.mjs` holds the approval decision.
- `policy.test.mjs` tests them as part of `pnpm test:ci`.

`.github/rulesets/protect-master.json` is the native Ruleset to import (see setup).

## Risk classification

The source of truth is `RULES` in `scripts/policy/risk.mjs`:

- **HIGH** covers:
  - CI, review and merge policy: `.github/`, `scripts/ci.mjs`, `scripts/policy/`;
  - AI instructions: `AGENTS.md`, `CLAUDE.md`, `.claude/`, `.agents/`, `.codex/`;
  - package scripts and dependency overrides;
  - migrations and storage provisioning;
  - Cloudflare configuration;
  - authentication, authorization and stored-data modules;
  - the web-to-API boundary;
  - deleting or moving an API module;
  - an incomplete changed-file list.
- **MEDIUM** covers app source and served assets, and anything no rule matches.
- **LOW** covers `docs/` and Markdown outside app source and assets.

Each file takes its highest matching level, and the PR takes its highest file. A renamed file counts under both names. Claude's own risk level can raise the result, never lower it. `.github/CODEOWNERS` lists exactly the HIGH path rules; a test keeps them in sync.

## Approval policy

| Effective risk | Approvals of the head commit | Also required |
| --- | --- | --- |
| LOW | none | Claude review completed for the head commit; no open blocking findings; `CI required` |
| MEDIUM | 1 | same |
| HIGH | 2, including a CODEOWNER | same; native code-owner review on owned paths |

An approval counts only if all of these hold:

- It comes from a human with write access.
- That human is not the PR author or the author of the head commit.
- It was given on the current head SHA.
- It is that reviewer's latest decision.

So a HIGH PR needs two reviewers besides its author: at least three people with write access. A reviewer's outstanding change request blocks the PR until they approve.

## Findings, re-review and false positives

- **Severity.** Findings get stable IDs (`F1`, `F2`, …). A **critical** or **high** finding blocks; **medium** and **low** are advisory.
- **What Claude is told.** Claude follows the review rules in `AGENTS.md` and the checklists in the `reviewer` skill. It reviews more deeply as risk rises. On MEDIUM and HIGH risk it confirms critical and high candidates with the `reviewer` subagent. Findings must point to a line in the diff; findings it cannot anchor are listed in the summary.
- **Re-review.** Every push triggers a re-review. Claude gets the earlier open findings and the diff since the last review, decides whether each is fixed or still open, and reviews the new changes. Fixed findings' threads are resolved. Repeats of open findings are dropped, and a finding without a verdict stays open.
- **State per commit.** Each summary records the finding state for its commit in a hidden marker. The gate trusts only markers that `github-actions[bot]` published for the exact head commit.
- **Accepting a false positive or a deliberate risk.** Comment on the PR conversation:

  ```text
  /accept F3 <justification, at least 10 characters>
  ```

  The comment counts only if all of these hold:
  - It was written or last edited after the finding was published.
  - Its author is a human with write access.
  - Its author is not the PR author.

  Then resolve the finding's thread, which the Ruleset requires. Edit or delete the comment to withdraw the acceptance.
- **Fixes stay with developers.** Claude has no tools that write.

## Failure handling

| Situation | `Approval gate` |
| --- | --- |
| Review pending, or not yet run for this commit | `pending` |
| Review could not run or publish (Claude error, usage limit, timeout, invalid output, API error) | `failure`: "failed to run (not a code finding)". Re-run **Claude review**. |
| Draft PR | `pending` |
| Fork PR, or a bot PR such as Dependabot (no secrets reach them) | blocked: a maintainer pushes the branch to this repository |
| New push | The new commit has no status until it is re-reviewed and re-approved |
| Gate error | `error`; `pending` is set before each evaluation |
| Unknown permission, or no CODEOWNERS | not authorized; HIGH cannot pass |

## Security model

- **Claude only reads.** It runs in `--permission-mode default` with only `Read`, `Grep`, `Glob` and the `reviewer` subagent. Bash, edits, writes and web access are denied. The prepare step writes the diffs outside the checkout (`--add-dir`). Claude uses the job's read-only `GITHUB_TOKEN`, not the Claude GitHub App.
- **Claude's configuration comes from the base branch.** On PRs the action restores `.claude/`, `CLAUDE.md` and `AGENTS.md` from base, and the prompt treats PR content as untrusted. The publisher validates Claude's output against the schema and neutralizes hidden HTML comments and `@mentions`.
- **The OAuth token is exposed narrowly.** `CLAUDE_CODE_OAUTH_TOKEN` exists only in the review job, which runs only for PRs from branches of this repository.
- **The PR cannot change the policy that judges it.** The gate runs from the default branch, through `pull_request_target`, `workflow_run` and `issue_comment`. It reads PR data through the API and never checks out or runs PR code. PRs that change workflows, `scripts/policy/`, CODEOWNERS, AI instructions or package scripts are HIGH and natively need a code owner.
- **Known boundary: writers.** The gate's status and the bot's reviews are written with `GITHUB_TOKEN`. Any user with write access can push a branch whose workflow writes them for any commit, so the gate cannot stop a writer from bypassing it. That is no exposure today: the owner is the only writer and, as admin, controls the Ruleset anyway.
  - Before giving anyone else write access, publish the status from a dedicated GitHub App instead:
    1. Create an app with `statuses: write`.
    2. Store its key in an environment limited to `master`.
    3. In the gate job, mint a token with `actions/create-github-app-token`.
    4. Pin the required check to that app's ID.
  - Text in a PR can still mislead Claude. MEDIUM and HIGH changes keep human approval; LOW changes rely on Claude and CI.

## One-time setup

1. **Claude credential.** Run `claude setup-token` with a Pro or Max account and store the result as the `CLAUDE_CODE_OAUTH_TOKEN` repository secret; it is already set. Reviews use that subscription's usage limits.
2. **Merge to `master`.** The gate only runs from the default branch, so it does not evaluate the PR that adds it.
3. **Settings → Actions → General:**
   - Require approval for fork PR workflows from all external contributors.
   - Keep default workflow permissions read-only.
   - Keep "Allow GitHub Actions to create and approve pull requests" off.
4. **People.** MEDIUM PRs need one other writer, and HIGH PRs need two, one of them a code owner. Add them as collaborators and list owners in CODEOWNERS. Do the GitHub App step in the security model first.
5. **Ruleset.** Once both checks have reported once, import it with `gh api -X POST repos/{owner}/{repo}/rulesets --input .github/rulesets/protect-master.json` or from Settings → Rules → Rulesets. It blocks direct pushes to `master` and has no bypass, so import it only when enough reviewers exist (step 4).
6. **Verify with disposable PRs:**
   - A docs-only change passes after its review with no approval.
   - An app change needs one approval.
   - A push after approval blocks until re-approval.
   - `/accept` unblocks a finding.
   - A HIGH-path change stays blocked until a code owner approves, even when the gate passes.

## Future automated fixer (not enabled)

A fixer would consume the open findings in the latest marker. Proposed design:

- A maintainer opts a PR in, for example with a label.
- A separate workflow pushes one commit per attempt with a `Claude-Fix-Attempt: <n>` trailer. It uses an app token, because pushes made with `GITHUB_TOKEN` do not trigger workflows.
- It stops after three attempts, counted from those trailers, or when no blocking findings remain.
- Fixer commits are re-reviewed like any push, and their author cannot approve them.
- It never edits HIGH paths, approves or merges.

## Limitations

- Usage limits or outages block merging until the review is re-run. There is no waiver.
- Breaking-contract detection uses paths and change types only. Claude's risk signal covers the rest.
- Retargeting a PR to `master` runs the gate but not the review. Push a commit to get a review.
- "Require approval of the most recent reviewable push" is off. GitHub does not document how it behaves with zero required approvals. The gate requires approval of the head commit by someone other than the PR author and the head commit author instead.
- Updating a branch from `master` creates a new head commit, so it needs a new review and new approvals.
