---
name: feature-workflow
description: Plan and run this repository's local agentic workflow for a feature, fix, or Linear issue. Use when asked to take a change through verification and draft PR review.
---

1. For an issue ID or URL, read the Linear requirements and acceptance criteria through the available Linear connector. Capture the ID, URL, and suggested branch if supplied. For a direct request, use the user's requirements.
2. Inspect the affected code. Propose the scope, implementation plan, and verification. Get plan approval before starting. Classify the goal as `docs`, `minor`, `feature`, `sensitive`, or `unknown` based on the approved requirements.
3. Follow the [workflow guide](../../../docs/specs/agentic-workflow.md) to write the approved JSON brief and start the runner from a clean checkout of the fetched default branch. Use a separate worktree when the current checkout has other work.
4. Report the local checks, findings, and proposed draft PR. Use `--resume <run-id> --publish` when the user has authorized the push and PR. Use `--resume <run-id>` to refresh CI and approval evidence.
5. Report the candidate commit and any blockers. The owner handles the live merge from GitHub. The dry run exercises deployment verification and the Linear Done transition.
