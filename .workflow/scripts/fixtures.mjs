import { newRun, runWorkflow } from "./workflow.mjs";

export function fixtures({
  intent = "feature",
  paths = ["apps/web/src/main.tsx"],
  review,
  ci = "SUCCESS",
  approval = true,
  smoke = true,
  deploymentMatches = true,
  issue = true,
} = {}) {
  const events = [];
  const base = "a".repeat(40);
  const mergedSha = "b".repeat(40);
  const approvals = approval
    ? [{ head: "1".padStart(40, "0"), author: "human-reviewer" }]
    : [];
  let commit = 0;
  let publishedHead;
  const head = () =>
    commit === 0 ? base : commit.toString(16).padStart(40, "0");
  const tools = {
    prepare: ({ branch }) => events.push(`feature branch ${branch}`),
    head,
    implement: ({ agents }, findings) => {
      events.push(
        `${findings.length ? "fix" : "implement"} with ${agents.implementer}`,
      );
      commit += 1;
    },
    verify: () => events.push("local checks"),
    publisher: () => "implementation-account",
    publish: (state) => {
      publishedHead = state.head;
      events.push(`draft PR ${state.head}`);
      return { number: 1, url: "https://example.invalid/pull/1" };
    },
    paths: () => paths,
    review: (state, role) => {
      events.push(`${role} review with ${state.agents.reviewer}`);
      return review ? review(state, role) : { risk: "R0", findings: [] };
    },
    evidence: () => {
      events.push("GitHub CI and approvals");
      return {
        head: publishedHead,
        state: "OPEN",
        author: "implementation-account",
        checks: [
          {
            workflowName: "CI",
            name: "validate",
            status: "COMPLETED",
            conclusion: ci,
          },
        ],
        approvals,
      };
    },
    delivery: {
      merge: () => {
        events.push("merge");
        return { head: publishedHead, sha: mergedSha };
      },
      deploy: (sha) => {
        events.push("Cloudflare Workers deployment");
        return { passed: true, sha: deploymentMatches ? sha : base };
      },
      smoke: () => {
        events.push("post-deployment smoke test");
        return smoke;
      },
      done: ({ id }) => events.push(`Linear ${id} → Done`),
    },
  };
  const brief = {
    title: "Add a welcome message",
    requirements: "Show a welcome message on the home page.",
    plan: "Update the web app and check the rendered message.",
    intent,
    ...(issue
      ? {
          issue: { id: "LAB-1", url: "https://linear.app/example/issue/LAB-1" },
        }
      : {}),
  };
  return {
    base,
    brief,
    tools,
    events,
    approvals,
    advance: () => {
      commit += 1;
    },
  };
}

export function dryRun(policy) {
  const { base, brief, tools, events } = fixtures();
  const state = newRun("dry-run", base, brief, policy);
  return {
    mode: "dry-run",
    ...runWorkflow(state, policy, tools, { publish: true }),
    events,
  };
}
