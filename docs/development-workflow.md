# Native Codex development workflow

Local Codex implements changes. Native Codex GitHub Code Review independently supplies advisory PR feedback. GitHub Actions validates code with deterministic exit codes. An independent human approves the final change and a human merges it. No OpenAI API key, AI process in Actions, review publisher, fixer loop or automatic commit/merge is required.

## Repository assessment and implemented scope

Assessment: 2026-12-06, starting from clean `refactor/clean-structure` at `6ce340e`. GitHub confirms `master` is the default branch, the repository is private and auto-merge is disabled. This implementation is on `codex/native-development-workflow`; it is not yet published or deployed.

| Area | Assessment and resulting change |
| --- | --- |
| Architecture | Preserve pnpm monorepo, React/Vite web Worker, separate Hono API Worker, service binding and D1. Both apps use the existing beta `cf` CLI and `cloudflare.config.ts`, not Wrangler. |
| Instructions | Root AGENTS.md was minimal; shared local skills allowed agent merges. Separate development/review sections, add meaningful API/web rules, and change the shared workflow to human handoff. Optional local reviewer adapters remain local. |
| Validation | Existing strict types, Biome formatting/lint/imports, token freshness, web Node tests and API Vitest/Miniflare/D1 tests are reused. No duplicate test framework or invented integration suite. |
| CI | Two path-filtered workflows duplicated lint and could leave required checks pending. Replace them with parallel jobs on every PR to `master`, pushes to `master`, and manual runs; add a stable fail-closed aggregate. |
| Security | No scanner workflows or local environment-file ignores existed. Add credential-file ignores, pinned Gitleaks, Semgrep CE and high/critical dependency auditing. The first audit exposed GHSA-37g9-w4hg-h9qr in `ws` 8.21.0; pin affected 8.x transitive resolutions to patched 8.23.0. |
| Governance | Add CODEOWNERS and a PR template. Remote enforcement remains manual: GitHub's Rulesets API currently returns 403, requesting GitHub Pro for this private repository. |
| Deployment | Keep both Workers, triggers, checked-out default-branch refs, credentials, D1 preparation and deploy commands. Only pin existing actions, add timeouts and record the actual source SHA in run summaries. |

Existing production considerations: API deployment can create/migrate D1 through `db:prepare`; web and API deploy independently; neither deployment waits for a new post-merge CI run. A retried deployment checks out the then-current default branch, which may differ from the triggering event SHA. These behaviors are preserved and must be considered in rollout review.

## One-time Codex setup

1. Install/update the official [Codex CLI](https://developers.openai.com/codex/cli/) locally if needed. Run `codex` in this checkout and choose **Sign in with ChatGPT** using the Plus account. Do not choose API-key authentication or add `OPENAI_API_KEY` to GitHub.
2. Open Codex on the web with the same account. Follow the GitHub connection flow, authorize the Codex GitHub integration, and grant access specifically to `nguyenminhtiend/engineering-workflow-lab`. If already connected, edit its GitHub installation's repository access. For an organization, its administrator may need to approve installation/SSO. Confirm the repository appears in Codex; connector access in a local session alone is not proof that native review is configured. See [Codex cloud setup](https://learn.chatgpt.com/docs/environments/cloud-environment).
3. In [Codex code review settings](https://chatgpt.com/settings/code-review), select the repository and enable **Automatic review** under **Review code**. Also enable automatic review in **Personal preferences** for the contributor whose PRs will be reviewed.
4. Configure **Review trigger** using the options actually displayed for the account. Prefer coverage of newly opened/ready PRs and later pushes when offered. The current general-review guide documents this selector without enumerating a stable set of option labels; do not copy Security Review's different trigger settings into Code Review. If a push has no observed review, comment `@codex review` explicitly.
5. Open a representative PR and confirm native inline findings/review summary or the associated completed review result. Record its head SHA and review/task link. A reaction indicates work started; silence or an empty thread is not proof of completion.

General review follows applicable `AGENTS.md` **Code Review Rules**. Repository-wide rules live at the root, with API/web rules next to their code. The current native guide says GitHub reviews report P0/P1 issues, so lower-priority defects can remain unreported. Local `.agents/skills`, `.codex/config.toml`, reviewer TOML files and Claude settings are not documented native GitHub-review configuration; this setup does not depend on them loading in the hosted reviewer. These settings and instructions do not create a reliable merge-blocking status check. Native AI feedback stays advisory. [Official native review guide](https://learn.chatgpt.com/docs/third-party/github)

### Manual, focused and repeat reviews

Post these yourself in the PR conversation as needed:

```text
@codex review
@codex review for authorization and cross-list data isolation
@codex review for issues in the database migration
```

After a correction, push the new commit and verify a new review covers that head; otherwise post `@codex review` again. Investigate inline findings through normal PR threads, link the correcting commit/test, or explain a false positive with evidence before the human resolves it. Deduplicate repeated findings across rounds. Requesting a focused review does not replace the human's review of the whole final change.

### Dedicated Security Review and subscription limits

Dedicated **Codex Security Review is not available on Plus** in the current official documentation. General Code Review can still identify security defects; deterministic security checks below work without a subscription upgrade. If an eligible account is used later, enable **Auto security review** under **Review security vulnerabilities**; select whose PRs to review and an available trigger: **On PR open**, **On every push**, or **Whenever code review runs**. Manual invocation is `@codex security review`. Check the associated task's Security Report, reporting threshold and completion; no posted security findings may only mean none met that threshold. [Official Security Review setup and eligibility](https://learn.chatgpt.com/docs/security/security-review)

Use the account's Codex usage view where available to record review allowance/credits. Do not assume a fixed Plus quota or that repeated reviews are unlimited. When quota or integration access prevents review, state that gap in the PR and obtain human review; never label it a successful AI review.

## Deterministic CI

`.github/workflows/ci.yml` runs without path filters, including documentation and policy PRs. Its jobs run in parallel; each app's typecheck, tests and build run sequentially in its own job to avoid shared-output races. Outdated executions are canceled. Every job has a timeout, read-only repository permission, pinned actions and no persisted checkout credentials. Dependency jobs cache the pnpm store against the lockfile. PR jobs have no Cloudflare secrets or privileged event.

| Job | Pass/fail evidence |
| --- | --- |
| Formatting, lint and tokens | `pnpm tokens:check`, then `pnpm lint` (one Biome check covers formatting, imports and lint). |
| Validate web | Existing web typecheck, Node unit/routing tests and `cf build`. |
| Validate api | Existing API typecheck, Vitest unit tests, Worker/D1 integration tests including persistence restart, and `cf build`. |
| Dependency vulnerabilities | `pnpm audit --audit-level=high` covers runtime and dev dependencies; high/critical findings and registry errors fail. Lower severities remain visible for triage. |
| Secret scanning | Gitleaks 8.30.1, checksum-verified, scans fetched Git history with redaction and built-in rules. Candidate configuration, ignore files and inline allow comments cannot suppress it. |
| Static security analysis | Semgrep CE 1.188.0 image pinned by digest; generic JS/TS and React security rules pinned to an upstream commit. Scans `apps` and `scripts`, disables metrics/inline suppressions, fails on findings and strict scan errors. |
| CI required | Runs with `always()` and succeeds only if every dependency job succeeds, including both app matrix entries. Failure, cancellation or skip fails the gate. |

The one explicit Semgrep rule exception is `detect-redos`, which upstream labels LOW confidence. It flags the pre-existing token-key regex even though its repeated alphanumeric groups are separated by a disjoint hyphen delimiter, avoiding ambiguous partitioning, and it processes checked-in build inputs. That heuristic is excluded by stable rule ID rather than changing application behavior or suppressing entire files. Other security rules remain blocking; re-evaluate this exception with rule updates. Static analysis cannot establish authorization correctness or complete security coverage.

Gitleaks and Semgrep run independently of application installs. Semgrep scans locally in its container; no Semgrep account/token, hosted upload or GitHub SARIF entitlement is needed. Tool/image/rule pins should be reviewed and updated together in normal human-reviewed PRs. Do not enable automatic update commits as part of this workflow. Follow [GitHub's immutable action pinning guidance](https://docs.github.com/en/actions/reference/security/secure-use) and the [Semgrep CE configuration](https://semgrep.dev/docs/semgrep-ci/sample-ci-configs).

CodeQL is not enabled: this is a private, personally owned repository, for which the documented GitHub Code Security eligibility is not satisfied. The implemented Semgrep check supplies static analysis without that dependency. If eligibility changes, evaluate CodeQL default setup and replace overlapping scans intentionally. Native secret scanning/push protection and Dependabot alerts can also be enabled in GitHub if the repository's plan permits; they are not prerequisites for these jobs. [CodeQL availability](https://docs.github.com/en/code-security/concepts/code-scanning/codeql/codeql-code-scanning)

### Local validation

Run the commands in [AGENTS.md](../AGENTS.md) against the final diff. The existing test commands already include both unit and integration coverage; do not run them twice under different names. Audit results depend on the current advisory database; scanner/install/network errors must not be swallowed.

For local security parity, install verified Gitleaks 8.30.1 for your OS and run the following from the root; the temporary config enables only the built-in rules:

```sh
printf '[extend]\nuseDefault = true\n' > /tmp/lab-gitleaks.toml
gitleaks git --config /tmp/lab-gitleaks.toml --redact --ignore-gitleaks-allow --gitleaks-ignore-path /dev/null --exit-code 1
gitleaks dir --config /tmp/lab-gitleaks.toml --redact --ignore-gitleaks-allow --gitleaks-ignore-path /dev/null --exit-code 1 .
```

The second command scans committed history; the third catches uncommitted files too (omit build/dependency folders locally if needed). Never paste scanner output containing an unredacted secret into a PR. Revoke/rotate a real leak before addressing history. [Gitleaks CLI](https://github.com/gitleaks/gitleaks)

For Semgrep, check out the exact upstream rules commit into a temporary directory, then use the same image digest, flags and rule paths as CI:

```sh
rules_dir=$(mktemp -d)
git clone --filter=blob:none --no-checkout https://github.com/semgrep/semgrep-rules.git "$rules_dir"
git -C "$rules_dir" checkout 8eb1ac1eaf0926a8b0434a68552f74edcda40db4 -- javascript/lang/security typescript/lang/security typescript/react/security
docker run --rm --volume "$PWD:/src:ro" --volume "$rules_dir:/rules:ro" --workdir /src \
  semgrep/semgrep:1.188.0@sha256:6b9720fe4840fd9469f9189ce61a8cfa5ff6200c786e7ef5a822c3ec58f880c8 \
  semgrep scan --metrics=off --disable-version-check --strict --error --disable-nosem \
  --no-rewrite-rule-ids --exclude-rule detect-redos \
  --config /rules/javascript/lang/security --config /rules/typescript/lang/security \
  --config /rules/typescript/react/security apps scripts
```

On policy/CI changes also run `actionlint .github/workflows/*.yml` and inspect permissions, triggers, checked-out refs and the aggregate failure path. Syntax checking locally does not establish successful execution on GitHub's hosted runners.

## GitHub Rulesets and human ownership

**Manual prerequisite:** GitHub currently rejects Rulesets access for this private repository with “Upgrade to GitHub Pro or make this repository public.” Do not make it public to work around this. Enable an appropriate private-repository plan first. Until then, the human approval policy is documented but cannot be claimed as platform-enforced. [Rulesets availability](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)

CODEOWNERS assigns the existing repository owner, `@nguyenminhtiend`, to all paths. Add an actual second trusted human collaborator with write permission and list them as an owner before requiring code-owner review of PRs authored by the current owner. An author cannot approve their own PR; bots cannot supply the required independent human accountability. Do not add a fake team or bypass to make a single-maintainer PR mergeable. CODEOWNERS in the base branch governs review requests. [GitHub code-owner behavior](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)

After CI has reported at least once, create **Settings → Rules → Rulesets → New branch ruleset**:

| Setting | Recommended value |
| --- | --- |
| Name / enforcement / target | `Protect master` / Active / default branch (`master`). |
| Bypass list | Empty by default; no AI/app bypass. If emergency access is unavoidable, restrict it to a named human role with a documented reason and retrospective. |
| Require a pull request | On; at least **1 independent human approval**. |
| Require code-owner review | On once valid independent human owners exist. |
| Dismiss stale approvals | On after new code changes. |
| Approval of most recent reviewable push | On; ensure a human other than the latest pusher reviews it. |
| Require status checks | Select **CI required**, using **GitHub Actions** as the expected source when offered. Require the branch to be up to date before merge. |
| Conversation resolution | On, after findings have been investigated and corrections verified. |
| Block force pushes / restrict deletions | On for the protected default branch. |

Confirm the exact emitted `CI required` name in a real run before saving; do not require the deleted `validate-web`/`validate-api` checks. Do not select a Codex reaction/review as a required CI check: the native documentation does not promise a stable mandatory status contract. Do not enable a merge queue without adding its `merge_group` validation trigger. Restrict repository write/admin access and Actions configuration changes to trusted people; CODEOWNERS is a review request mechanism, not an access-control boundary.

Test enforcement using a disposable draft PR: missing approval must prevent merge; a failing validation must make `CI required` fail; a later push must invalidate the earlier approval; a reviewer must inspect the new head before approving. Do not merge this test. Resolving a discussion alone never establishes review of the latest commit. Repository files cannot prevent a privileged administrator from weakening policy; limit and audit those privileges. [GitHub review/check rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)

## Daily review and repair lifecycle

1. Developer uses local Codex to inspect, plan and implement the scoped change on a feature branch.
2. Developer self-reviews the diff, checks for secrets and runs local validation.
3. Developer commits, pushes and creates a PR with the template's evidence and risk details. No automatic commits.
4. Native Codex independently reviews through GitHub; CI runs in parallel.
5. Developer checks actual CI results and investigates each AI finding against code and requirements.
6. Developer uses local Codex to make minimal corrections and meaningful regression tests.
7. Developer reruns affected checks, commits and pushes the corrections.
8. CI reruns. Verify native re-review of the latest head or request it with `@codex review`.
9. Link confirmed fixes in their threads. Document false-positive evidence; a human decides dismissal/deferment. Repeat until confirmed issues are addressed.
10. Record final head SHA, completed Codex review/task link, CI results and outstanding limits in the PR.
11. Independent human reviewer checks the final diff, security/data implications and test evidence, then approves in GitHub. New code requires renewed review.
12. A human verifies required checks, code-owner approval and conversation resolution, then merges through GitHub. Existing Cloudflare CD starts after merge.

If Codex is unavailable or out of quota, say so; deterministic checks and a full human review remain necessary. Do not manufacture a passing AI status. If CI fails, fix the cause or stop the handoff with an explicit blocker. No blanket scanner baseline, silent suppression or `continue-on-error` is part of this setup; keep any narrow, evidence-backed exception explicit and human-reviewed.

## Review quality evaluation

Start with roughly 10–20 representative historical PRs spanning ordinary changes, authorization/data changes, concurrency/retry cases and known defects, plus safe counterexamples. Use existing PRs in manual review where supported, or isolated draft branches that reproduce each original pre-fix diff against its original base. Never merge evaluation PRs or add real credentials/production data. Account for final code that may already contain the fix and for hindsight leakage from PR discussions; record contaminated examples separately.

Before seeing Codex output, a human labels expected defects and safe cases using incident evidence, tests and actual behavior. Preserve original base/head SHAs. Another human adjudicates disputed labels where feasible. Run native `@codex review`, record its actual completion/head and manually map deduplicated findings to independently confirmed defects. AI findings are hypotheses, not ground truth; a previously unknown finding becomes a true positive only after human verification.

Use one existing GitHub issue or a local spreadsheet with this per-case schema; no dashboard/database is needed:

```text
PR/link | base SHA | head SHA | category | known defects | safe cases
review/task link | trigger/time | completed time | review/correction rounds
finding ID/location | human label (TP/FP/duplicate/uncertain) | evidence
accepted correction? | missed known defect IDs | usage before/after or N/A
```

| Metric | Definition |
| --- | --- |
| Precision | Confirmed distinct true-positive findings / all adjudicated distinct findings (`TP / (TP + FP)`). |
| Recall against known defects | Distinct known defects found / all independently labeled known defects (`TP_known / (TP_known + FN_known)`). This is sample recall, not recall over every possible bug. |
| False-positive rate | `FP / (FP + TN)` only for a predefined, consistently counted set of labeled safe cases. If true negatives cannot be counted, report N/A and the false-discovery proportion `FP / (TP + FP)` instead; do not call that FPR. |
| Actionable findings per PR | Distinct human-confirmed findings requiring a correction / reviewed PRs; report median/range as well as mean. |
| Human acceptance | Findings accepted for correction / adjudicated distinct findings; track accepted-but-deferred separately from fixed. |
| Rounds | Review and correction cycles per PR; include unresolved cases. |
| Duration | Request-to-completion wall time; report queue time separately when observable. |
| Usage | Account-displayed review allowance/credits before/after when observable, otherwise N/A. Separate other concurrent usage. |

Exclude duplicates from finding metrics, preserve uncertain labels separately, and report zero denominators as N/A. Track severity and category so strong results on ordinary PRs cannot hide missed authorization defects. This is a lightweight, manually labeled pilot, not a statistically complete safety claim.

Reassess after the pilot and periodically after instruction/model changes. First improve noisy instructions and add regression tests for confirmed misses. Agree on thresholds and review representative errors before considering any AI gate. If precision/acceptance and correction quality become consistently useful, propose a bounded local repair experiment with human-verified diffs, deterministic checks and no merge authority. Evaluate autonomous merging separately, last; none of those later phases is enabled here.

## Cloudflare deployment and operations

Production remains two separate Workers. Web uses merged-PR `pull_request_target: closed`, checks `merged` and the default base, then checks out the trusted current default branch; it never checks out the PR head. API uses pushes to `master`, prepares remote D1, builds, then deploys. Production concurrency remains serialized with `cancel-in-progress: false`; PR CI cancellation does not interrupt migrations. Existing `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` secrets are exposed only in their current deployment/preparation steps. Keep the API token scoped to the necessary account/Workers/D1 permissions and rotate it; never expose it to native review or PR validation. [Cloudflare external CI setup](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)

### Previews and environment isolation

No preview resources or production settings were changed. The [README preview table](../README.md#cloudflare-previews) describes Workers Builds setup, which must be checked manually in Cloudflare. With explicit resource approval, configure branch Previews for both apps and ensure preview `API` and `TODOS` point only to isolated preview services/storage. Do not reuse production D1 or run production `db:prepare` on a PR. Prefer Workers Previews over Version URLs, which use production bindings. Allow preview credentials only for trusted branches; never execute arbitrary fork code with deployment secrets. Verify the installed beta CLI's `cf previews deploy --help` and current dashboard settings before enabling the commands. [Build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) · [Previews](https://developers.cloudflare.com/workers/configuration/previews/)

Environment-specific modes/bindings, automatic smoke-test gates, deployment ordering and protected GitHub deployment environments are follow-up changes requiring explicit approval and a review of the existing D1 lifecycle. Do not introduce a new production mode or rename Workers during workflow setup.

### Manual health checks

After an authorized preview or production deployment, set the actual URL printed by Cloudflare and run these read-only checks:

```sh
export LAB_WEB_URL='https://replace-with-the-actual-deployed-worker-url'
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
const base = process.env.LAB_WEB_URL;
assert.ok(base?.startsWith('https://'));
const get = (path) => fetch(new URL(path, base), { signal: AbortSignal.timeout(20_000) });
for (const path of ['/', '/todos']) {
  const response = await get(path);
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get('content-type') ?? '', /text\/html/, path);
}
const health = await get('/api/health');
assert.equal(health.status, 200);
assert.deepEqual(await health.json(), { status: 'ok' });
const missing = await get('/api/missing');
assert.equal(missing.status, 404);
assert.doesNotMatch(missing.headers.get('content-type') ?? '', /text\/html/);
console.log('SPA routes, API service binding and API 404 passed');
JS
```

Also check the API Worker's actual `/api/health` URL and inspect Cloudflare errors/traces. This health endpoint is static: it does **not** prove D1 readiness or task persistence. Exercise list CRUD/restart only in an approved isolated preview/test environment, using synthetic data. Test browser loading/errors, direct navigation and keyboard behavior when UI changes warrant it.

### Version tracking and rollback

For each release record the Actions run URL, **checked-out SHA from its summary**, both Cloudflare version/deployment IDs from CLI/dashboard output, migration state and smoke-test evidence in the PR/release conversation. Do not assume the event SHA equals the code deployed by a retry. The installed beta CLI emits its own build-output version; keep its pinned version rather than editing generated output to match newer documentation.

For an incident, a human selects a known-good compatible version under each Worker's **Deployments** tab and performs a rollback, then repeats health checks. Confirm web/API compatibility and database migration compatibility first: Worker rollback does not undo D1 schema/data changes. Maintain backward-compatible migrations and a reviewed data recovery plan before a future migration. [Worker versions](https://developers.cloudflare.com/workers/versions-and-deployments/) · [Worker rollback constraints](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

Cloudflare supports gradual deployments; consider them after reliable health signals and backward-compatible bindings/migrations exist. Feature flags are appropriate for future high-impact behavior, but no flag service or traffic split is introduced here. Changing production deployment activation, triggers, resources or schema needs explicit approval. [Gradual deployments](https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/)

## Manual activation checklist

- [ ] Enable native Codex GitHub Code Review and verify a completed review on a real PR, including a later push.
- [ ] Enable GitHub Actions, allow the pinned actions/container and run the new workflow remotely; confirm `CI required` is the emitted check name.
- [ ] Obtain private-repository Rulesets support, add a second human owner with write access, then activate and test the recommended Ruleset. Until then, mandatory human approval is a process rule, not enforced protection.
- [ ] Review the security tool/rule pins and any actual findings; do not bypass failing gates.
- [ ] Confirm existing Cloudflare credentials, deployments and optional Workers Builds preview settings manually. No Cloudflare API mutation or live deployment was performed during this setup.
- [ ] Run the review-quality pilot before considering automated fixing; keep merge authority human.
