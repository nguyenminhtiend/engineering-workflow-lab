import {
  assert,
  classifyRisk,
  isSha,
  mergeBlockers,
  readReview,
} from "./policy.mjs";

export function newRun(id, base, brief, policy, agents = policy.agents) {
  const slug =
    brief.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "feature";
  const branch =
    brief.branch ??
    (brief.issue
      ? `feat/${brief.issue.id.toLowerCase()}-${slug}`
      : `codex/${slug}`);
  assert(
    ![policy.baseBranch, "master", "main"].includes(branch),
    "Choose a feature branch.",
  );
  return {
    version: 1,
    id,
    base,
    branch,
    brief,
    agents,
    spec: `docs/specs/${brief.issue?.id.toLowerCase() ?? slug}.md`,
    head: null,
    verified: false,
    reviews: {},
    fixAttempts: 0,
    pr: null,
    publisher: null,
    publishedHead: null,
  };
}

const hasBlockingSeverity = ({ severity }) => severity !== "low";

export function runWorkflow(
  state,
  policy,
  tools,
  { publish = false, save = () => {} } = {},
) {
  assert(
    !publish || policy.allowDraftPr,
    "Draft PR publishing is disabled by policy.",
  );
  tools.prepare(state);
  if (tools.head(state) === state.base) tools.implement(state, []);

  function report(assessment, status, blockers = []) {
    const result = {
      status,
      run: state.id,
      branch: state.branch,
      head: state.head,
      pr: state.pr?.url ?? null,
      ...assessment,
      fixAttempts: state.fixAttempts,
      findings: state.reviews,
      blockers,
    };
    save(state);
    return result;
  }

  for (;;) {
    const head = tools.head(state);
    assert(head !== state.base, "Implementation has no candidate commit.");
    if (head !== state.head) {
      state.head = head;
      state.verified = false;
      state.reviews = {};
      save(state);
    }
    if (!state.verified) {
      tools.verify(policy);
      assert(
        tools.head(state) === head,
        "Verification changed the candidate. Inspect it and resume.",
      );
      state.verified = true;
      save(state);
    }
    const paths = tools.paths(state);
    assert(
      paths.length > 0,
      "The candidate has no changes relative to its base.",
    );
    if (publish && state.publishedHead !== head) {
      state.publisher = tools.publisher(state);
      save(state);
      state.pr = tools.publish(state, policy);
      state.publishedHead = head;
      save(state);
    }

    for (const [role, review] of Object.entries(state.reviews))
      readReview(review, role, paths);
    const assess = () =>
      classifyRisk(
        policy,
        state.brief.intent,
        paths,
        Object.values(state.reviews),
      );
    let assessment = assess();
    for (
      let role = assessment.reviewers.find(
        (name) => !Object.hasOwn(state.reviews, name),
      );
      role;
      role = assessment.reviewers.find(
        (name) => !Object.hasOwn(state.reviews, name),
      )
    ) {
      state.reviews[role] = readReview(tools.review(state, role), role, paths);
      assert(
        tools.head(state) === head,
        "The candidate changed during review. Resume on the current commit.",
      );
      save(state);
      assessment = assess();
    }

    const findings = Object.values(state.reviews)
      .flatMap(({ findings }) => findings)
      .filter(hasBlockingSeverity);
    if (findings.length > 0) {
      if (state.fixAttempts >= policy.maxFixAttempts) {
        return report(assessment, "blocked", [
          "Unresolved blocking review findings. Apply fixes and resume.",
        ]);
      }
      state.fixAttempts += 1;
      save(state);
      tools.implement(state, findings);
      assert(
        tools.head(state) !== head,
        "The fix produced no new commit. Apply fixes and resume.",
      );
      continue;
    }

    const evidence = state.pr
      ? tools.evidence(state, assessment, policy)
      : null;
    const blockers = mergeBlockers(policy, state, assessment, evidence);
    assert(
      tools.head(state) === head,
      "The candidate changed before the gate finished. Resume on the current commit.",
    );
    if (blockers.length > 0) return report(assessment, "blocked", blockers);
    if (!tools.delivery) return report(assessment, "ready");

    const { merge, deploy, smoke, done } = tools.delivery;
    const merged = merge(state);
    if (merged?.head !== head || !isSha(merged.sha)) {
      return report(assessment, "blocked", [
        "Merge confirmation for the reviewed commit is missing.",
      ]);
    }
    const deployment = deploy(merged.sha);
    if (
      !deployment?.passed ||
      deployment.sha !== merged.sha ||
      !smoke(deployment)
    ) {
      return report(assessment, "blocked", [
        "Deployment and smoke verification must pass for the merged commit.",
      ]);
    }
    if (state.brief.issue) done(state.brief.issue);
    return report(assessment, "complete");
  }
}
