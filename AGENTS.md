# Project conventions

- Keep the web app in `apps/web`. Use pnpm from the repository root, strict TypeScript, React, and plain CSS. Keep application logic in the frontend and use Biome for linting.
- Keep changes scoped to the agreed requirements and plan. Prefer the existing tooling and add dependencies only when the task needs them. Use the Linear-generated feature branch when available.

## Development workflow

Use the shared [feature-workflow](.agents/skills/feature-workflow/SKILL.md) for a Linear issue or direct request. The main agent owns exploration, planning, implementation, validation, review remediation, and PR preparation. Use native Claude Code or Codex skills and subagents; do not add a workflow runner or external agent framework.

### Risk and approval

Classify by impact and changed behavior, using the highest applicable level. File count alone does not establish risk.

| Risk | Examples | Plan approval | Review |
| --- | --- | --- | --- |
| low | Copy, ordinary docs, isolated styling, small reversible fixes with understood behavior | Proceed within the request | Main-agent review; skip specialists for trivial changes |
| medium | Scoped UI/API behavior, state transitions, validation, error handling | Present the plan; proceed within clear requirements | Relevant domain specialist; testing when behavior or coverage warrants it |
| high | Auth, permissions, secrets, payments, data/schema migrations, architecture, dependencies/tooling, CI/deployment, agent or merge policy | Explicit human approval before implementation | Security plus affected domain specialists; testing for changed behavior |

Treat uncertain risk as high until resolved. `AGENTS.md`, `CLAUDE.md`, native agent configuration, and workflow skills are policy changes even though they are documentation. Use the Linear issue or current user prompt as the requirements source. Keep the plan, risk rationale, approval, review findings, and verification in the conversation and PR; do not create or update specs, plans, reports, or other documentation files unless the user explicitly requests them. Reassess when scope changes and obtain fresh approval for new high-risk scope.

Run `pnpm tokens:check`, `pnpm lint`, `pnpm typecheck`, applicable tests, and `pnpm build` from the root. Report missing test suites and skipped checks explicitly; a build is not a test. Do not invent a passing test result. Keep findings and validation tied to the final reviewed change.

Verify locally and present the concrete diff, findings, and validation before requesting authorization to push and create a PR, unless already authorized in the session. Never push directly to the default branch or force-push shared work.

### Specialist review

- Only the main agent delegates. Use native `review-architecture`, `review-frontend`, `review-backend`, `review-security`, and `review-testing` agents as relevant. Architecture includes CI, deployment, and tooling. Do not run all five by default.
- Run at most three subagents concurrently, including resumed agents. Finish/close agents before starting another batch. No recursive delegation, agent teams, CLI-spawned agents, or custom orchestration.
- Give each reviewer the relevant Linear requirements or user prompt, agreed plan, risk, base and head revisions, changed paths, and validation evidence directly in the handoff. Do not require a saved spec. Start independent reviews without the implementer's conclusions or other reviewers' findings. Do not edit while reviewers are running.
- Reviewers read the actual diff and surrounding code. They must not edit any files, run commands that write/build/install, commit, publish, change external state, or delegate. Return findings to the main agent, which owns fixes and running checks.
- Each report identifies its role, reviewed revisions/diff, scope, and limitations. Each actionable finding includes severity (`critical`, `high`, `medium`, `low`), file, line, evidence or reproduction, impact, and a recommended fix. Use a changed line where possible; label baseline issues separately. Say `No actionable findings` when appropriate. Separate uncertain risks and optional suggestions from demonstrated defects.
- The main agent validates and deduplicates findings, records accepted/rejected/deferred dispositions with reasons, fixes valid issues, reruns affected checks, and asks the affected reviewer to re-review the fix and adjacent regressions. Allow at most two remediation rounds after the initial review. Escalate unresolved actionable issues or disputed findings after round two; do not publish as ready or enable auto-merge while unresolved. A blocked PR may be published only with human authorization and a clear blocker list.

### Merge and deployment

Eligible low-risk PRs may use GitHub's native auto-merge after publication authorization, local validation, completed reviews, and successful required GitHub checks for the current head. Eligibility also requires verified enforced default-branch protections/rules, at least the `CI` / `validate` check, satisfied human review requirements, no unresolved findings, and repository support for auto-merge. Missing, stale, skipped, or unreadable evidence makes the PR ineligible.

Preserve all existing protections, required checks, approvals, and merge-queue rules. Do not change repository settings, use bypass/admin flags, or fall back to an immediate merge. Medium/high-risk and ineligible low-risk PRs go to the owner for merge.

Before pushing follow-up commits to an existing PR or changing its base, disable any enabled native auto-merge and verify it is off. Also disable it when observed evidence becomes stale or eligibility fails. If disabling or verification fails, stop further PR mutations and escalate. Re-enable only after fresh risk assessment, affected validation/reviews, and all eligibility gates pass for the updated candidate.

GitHub Actions owns deployment after merge. Agents do not deploy manually or mark a Linear issue Done based only on a merge or local simulation.
