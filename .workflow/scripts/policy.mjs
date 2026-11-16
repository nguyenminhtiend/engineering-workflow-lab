import { parse } from "yaml";

const levels = ["R0", "R1", "R2", "R3"];
const intentRisk = new Map([
  ["docs", "R0"],
  ["minor", "R1"],
  ["feature", "R2"],
  ["sensitive", "R3"],
  ["unknown", "R2"],
]);
const severities = ["low", "medium", "high", "critical"];
const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" && value.trim().length > 0;
const list = (value, predicate) =>
  Array.isArray(value) && value.every(predicate);
const role = (value) => text(value) && /^[a-z][a-z0-9-]*$/.test(value);
const checkName = (value) =>
  text(value) && /^[a-zA-Z0-9][a-zA-Z0-9:_-]*$/.test(value);
export const isAgent = (value) => value === "claude" || value === "codex";
export const isSha = (value) =>
  text(value) && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function readPolicy(source) {
  const policy = parse(source, { maxAliasCount: 0 });
  assert(
    record(policy) && policy.version === 1,
    "Invalid workflow policy version.",
  );
  assert(text(policy.baseBranch), "The policy needs a base branch.");
  assert(
    isAgent(policy.agents?.implementer) && isAgent(policy.agents?.reviewer),
    "Invalid agent configuration.",
  );
  assert(typeof policy.allowDraftPr === "boolean", "Invalid draft PR policy.");
  assert(
    Number.isInteger(policy.maxFixAttempts) &&
      policy.maxFixAttempts >= 0 &&
      policy.maxFixAttempts <= 3,
    "Set maxFixAttempts between 0 and 3.",
  );
  assert(
    list(policy.requiredChecks, checkName) &&
      policy.requiredChecks.length &&
      list(policy.optionalChecks, checkName),
    "Invalid local check configuration.",
  );
  assert(
    list(
      policy.requiredCi,
      (check) => text(check?.workflow) && text(check?.job),
    ) && policy.requiredCi.length,
    "At least one CI job is required.",
  );
  assert(
    list(policy.humanApproval, (risk) => levels.includes(risk)) &&
      ["R2", "R3"].every((risk) => policy.humanApproval.includes(risk)),
    "R2 and R3 require human approval.",
  );
  assert(
    levels.every((risk) => list(policy.reviewersByRisk?.[risk], role)) &&
      new Set(policy.reviewersByRisk.R3).size >= 2,
    "Invalid reviewers by risk. R3 requires multiple reviewers.",
  );
  assert(
    list(
      policy.paths,
      (rule) =>
        text(rule?.pattern) &&
        levels.includes(rule.risk) &&
        list(rule.reviewers, role),
    ) && policy.paths.length,
    "Invalid path rules.",
  );
  return {
    ...policy,
    paths: policy.paths.map((rule) => ({
      ...rule,
      pattern: new RegExp(rule.pattern, "i"),
    })),
  };
}

export function readBrief(data) {
  assert(
    record(data) &&
      text(data.title) &&
      !/[\r\n]/.test(data.title) &&
      text(data.requirements) &&
      text(data.plan),
    "The brief needs a single-line title, requirements, and an approved plan.",
  );
  const intent = data.intent ?? "unknown";
  assert(
    intentRisk.has(intent),
    "Use docs, minor, feature, sensitive, or unknown for intent.",
  );
  if (data.issue !== undefined) {
    assert(
      record(data.issue) &&
        text(data.issue.id) &&
        /^[A-Z0-9_-]+-\d+$/.test(data.issue.id),
      "Invalid Linear issue ID.",
    );
    assert(
      text(data.issue.url) &&
        URL.canParse(data.issue.url) &&
        new URL(data.issue.url).protocol === "https:",
      "Supply the HTTPS issue URL.",
    );
  }
  const branch = data.branch;
  assert(
    branch === undefined ||
      (text(branch) && /^[a-zA-Z0-9][a-zA-Z0-9./_-]*$/.test(branch)),
    "Invalid feature branch name.",
  );
  return { ...data, intent };
}

export function classifyRisk(policy, intent, paths, reviews = []) {
  const matching = paths.map((file) => {
    const words = file.replace(/([a-z0-9])([A-Z])/g, "$1-$2");
    return policy.paths.filter(
      ({ pattern }) => pattern.test(file) || pattern.test(words),
    );
  });
  const rules = matching.flat();
  const unknown =
    intent === "unknown" || matching.some((matches) => matches.length === 0);
  const candidates = [
    intentRisk.get(intent),
    ...rules.map(({ risk }) => risk),
    ...reviews.map(({ risk }) => risk),
  ];
  if (unknown) candidates.push("R2");
  const risk =
    levels[
      Math.max(...candidates.map((candidate) => levels.indexOf(candidate)))
    ];
  const reviewers = new Set([
    ...rules.flatMap((rule) => rule.reviewers),
    ...policy.reviewersByRisk[risk],
  ]);
  if (risk !== "R0" && reviewers.size === 0) reviewers.add("qa");
  return {
    risk,
    unknown,
    reviewers: risk === "R0" ? [] : [...reviewers],
    needsApproval: unknown || policy.humanApproval.includes(risk),
  };
}

const findingSchema = {
  type: "object",
  additionalProperties: false,
  required: ["severity", "file", "line", "explanation", "fix"],
  properties: {
    severity: { type: "string", enum: severities },
    file: { type: "string" },
    line: { type: "integer" },
    explanation: { type: "string" },
    fix: { type: "string" },
  },
};

export const reviewSchema = {
  type: "object",
  additionalProperties: false,
  required: ["risk", "findings"],
  properties: {
    risk: { type: "string", enum: levels },
    findings: { type: "array", items: findingSchema },
  },
};

export function readReview(result, reviewer, paths) {
  assert(
    record(result) &&
      levels.includes(result.risk) &&
      list(
        result.findings,
        (finding) =>
          record(finding) &&
          severities.includes(finding.severity) &&
          paths.includes(finding.file) &&
          Number.isInteger(finding.line) &&
          finding.line > 0 &&
          text(finding.explanation) &&
          text(finding.fix),
      ),
    `Missing or invalid ${reviewer} review. Resume to retry it.`,
  );
  return result;
}

const rejectingCheck = new Set([
  "ACTION_REQUIRED",
  "CANCELLED",
  "ERROR",
  "FAILURE",
  "STALE",
  "STARTUP_FAILURE",
  "TIMED_OUT",
]);

export function mergeBlockers(policy, state, assessment, evidence) {
  if (!evidence) return ["Draft PR is pending publication."];
  if (evidence.head !== state.head || evidence.state !== "OPEN")
    return ["An open PR for the current commit is required."];
  const blockers = [];
  for (const { workflow, job } of policy.requiredCi) {
    const checks = evidence.checks.filter(
      (check) => check.workflowName === workflow && check.name === job,
    );
    if (
      !checks.length ||
      checks.some(
        (check) =>
          check.status !== "COMPLETED" || check.conclusion !== "SUCCESS",
      )
    ) {
      blockers.push(`Waiting for successful CI job ${workflow} / ${job}.`);
    }
  }
  for (const check of evidence.checks) {
    if (rejectingCheck.has(check.conclusion ?? check.state)) {
      blockers.push(`Failed check: ${check.name ?? check.context}.`);
    }
  }
  const authors = [state.publisher, evidence.author].map((author) =>
    author?.toLowerCase(),
  );
  const approval = evidence.approvals.find(
    (review) =>
      review.head === state.head &&
      review.author &&
      !authors.includes(review.author.toLowerCase()),
  );
  if (assessment.needsApproval && !approval)
    blockers.push("An independent human approval for this commit is required.");
  if (evidence.changesRequested)
    blockers.push("A GitHub reviewer requested changes.");
  return blockers;
}
