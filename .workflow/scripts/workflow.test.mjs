import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dryRun, fixtures } from "./fixtures.mjs";
import { classifyRisk, readPolicy } from "./policy.mjs";
import { newRun, runWorkflow } from "./workflow.mjs";

const source = readFileSync(new URL("../policy.yaml", import.meta.url), "utf8");
const policy = readPolicy(source);
const file = "apps/web/src/main.tsx";

function scenario(options, agents) {
  const fixture = fixtures(options);
  const state = newRun("test", fixture.base, fixture.brief, policy, agents);
  const run = (publish = true) =>
    runWorkflow(state, policy, fixture.tools, { publish });
  return { ...fixture, state, run };
}

test("dry run follows the full workflow through smoke verification and Linear", () => {
  const result = dryRun(policy);
  assert.equal(result.status, "complete");
  assert.equal(result.risk, "R2");
  assert.deepEqual(
    result.events.map((event) => event.replace(/^draft PR .*$/, "draft PR")),
    [
      "feature branch feat/lab-1-add-a-welcome-message",
      "implement with claude",
      "local checks",
      "draft PR",
      "frontend review with codex",
      "qa review with codex",
      "GitHub CI and approvals",
      "merge",
      "Cloudflare Workers deployment",
      "post-deployment smoke test",
      "Linear LAB-1 → Done",
    ],
  );
});

test("trivial docs skip reviews and still require successful CI", () => {
  const { events, run } = scenario({
    intent: "docs",
    paths: ["README.md"],
    ci: "FAILURE",
    approval: false,
  });
  const result = run();
  assert.equal(result.risk, "R0");
  assert.deepEqual(result.reviewers, []);
  assert.equal(result.status, "blocked");
  assert.match(result.blockers.join(), /CI/);
  assert.equal(events.includes("merge"), false);
});

test("a direct UI fix routes frontend review and supports swapping agents", () => {
  const { events, run } = scenario(
    { intent: "minor", approval: false, issue: false },
    { implementer: "codex", reviewer: "claude" },
  );
  const result = run();
  assert.equal(result.status, "complete");
  assert.equal(result.risk, "R1");
  assert.deepEqual(result.reviewers, ["frontend"]);
  assert.ok(events.includes("implement with codex"));
  assert.ok(events.includes("frontend review with claude"));
  assert.equal(
    events.some((event) => event.startsWith("Linear")),
    false,
  );
});

test("sensitive paths set risk floors and unknown changes require a human", () => {
  for (const path of [
    ".github/workflows/cd.yml",
    ".workflow/policy.yaml",
    "AGENTS.md",
    "apps/web/cloudflare.config.ts",
    "apps/web/src/UserAuth.ts",
    "schema.sql",
  ]) {
    const result = classifyRisk(policy, "docs", [path], [{ risk: "R0" }]);
    assert.equal(result.risk, "R3", path);
    assert.ok(result.needsApproval, path);
    assert.ok(result.reviewers.includes("security"), path);
    assert.ok(result.reviewers.length >= 2, path);
  }
  for (const result of [
    classifyRisk(policy, "unknown", [file]),
    classifyRisk(policy, "minor", ["unmapped.txt"]),
    classifyRisk(policy, "docs", ["docs/change.mjs"]),
  ]) {
    assert.equal(result.risk, "R2");
    assert.ok(result.unknown && result.needsApproval);
  }
  assert.throws(
    () =>
      readPolicy(
        source.replace("humanApproval: [R2, R3]", "humanApproval: []"),
      ),
    /human approval/,
  );
  assert.throws(
    () => readPolicy(source.replace("maxFixAttempts: 3", "maxFixAttempts: 4")),
    /maxFixAttempts/,
  );
});

test("a review can increase risk and add another required reviewer", () => {
  const { run } = scenario({
    intent: "minor",
    approval: false,
    review: (_, role) => ({
      risk: role === "frontend" ? "R2" : "R0",
      findings: [],
    }),
  });
  const result = run();
  assert.equal(result.risk, "R2");
  assert.deepEqual(result.reviewers, ["frontend", "qa"]);
  assert.match(result.blockers.join(), /independent human/);
});

test("missing or malformed required reviews stop the run", () => {
  const { events, run, state, tools } = scenario({
    review: (_, role) =>
      role === "frontend" ? { risk: "R1", findings: [] } : undefined,
  });
  assert.throws(() => run(), /invalid qa review/);
  assert.equal(events.includes("merge"), false);
  assert.deepEqual(Object.keys(state.reviews), ["frontend"]);
  tools.review = () => ({ risk: "R2", findings: [] });
  assert.equal(run().status, "complete");
  assert.equal(
    events.filter((event) => event.startsWith("frontend review")).length,
    1,
  );
});

test("verification failure stops before publication", () => {
  const { events, run, state, tools } = scenario();
  tools.verify = () => {
    throw new Error("lint failed");
  };
  assert.throws(() => run(), /lint failed/);
  assert.equal(state.verified, false);
  assert.equal(
    events.some((event) => event.startsWith("draft PR")),
    false,
  );
});

test("resume keeps checks for the same head and discards old reviews and approvals on a new commit", () => {
  const { events, run, advance } = scenario();
  assert.equal(run(false).status, "blocked");
  assert.equal(run().status, "complete");
  assert.equal(events.filter((event) => event === "local checks").length, 1);
  advance();
  assert.match(run(false).blockers.join(), /current commit/);
  assert.match(run().blockers.join(), /independent human/);
  assert.equal(events.filter((event) => event === "local checks").length, 2);
  assert.equal(
    events.filter((event) => event.startsWith("frontend review")).length,
    2,
  );
});

test("a publishing account cannot satisfy the human approval gate", () => {
  const { approvals, run } = scenario();
  approvals[0].author = "IMPLEMENTATION-ACCOUNT";
  assert.match(run().blockers.join(), /independent human/);
});

test("a missing CI result or requested changes block merge", () => {
  const { run, tools } = scenario();
  const original = tools.evidence;
  tools.evidence = () => ({
    ...original(),
    checks: [],
    changesRequested: true,
  });
  assert.match(
    run().blockers.join(),
    /Waiting for successful CI.*requested changes/,
  );
});

const finding = {
  severity: "medium",
  file,
  line: 10,
  explanation: "The added control lacks a label.",
  fix: "Add an accessible label.",
};

test("medium findings trigger at most three fixes with fresh verification and reviews", () => {
  const { events, run } = scenario({
    intent: "minor",
    review: () => ({ risk: "R1", findings: [finding] }),
  });
  const result = run();
  assert.equal(result.status, "blocked");
  assert.equal(result.fixAttempts, 3);
  assert.equal(events.filter((event) => event === "fix with claude").length, 3);
  assert.equal(events.filter((event) => event === "local checks").length, 4);
  assert.equal(
    events.filter((event) => event.startsWith("frontend review")).length,
    4,
  );
  assert.equal(events.includes("merge"), false);
});

test("a successful fix can proceed with a new head and clean reviews", () => {
  const { run } = scenario({
    intent: "minor",
    review: ({ fixAttempts }) => ({
      risk: "R1",
      findings: fixAttempts ? [] : [finding],
    }),
  });
  const result = run();
  assert.equal(result.status, "complete");
  assert.equal(result.fixAttempts, 1);
  assert.deepEqual(result.findings.frontend.findings, []);
});

test("a smoke failure or deployment for a different commit prevents Linear completion", () => {
  for (const options of [{ smoke: false }, { deploymentMatches: false }]) {
    const { events, run } = scenario(options);
    assert.equal(run().status, "blocked");
    assert.equal(
      events.some((event) => event.startsWith("Linear")),
      false,
    );
  }
});
