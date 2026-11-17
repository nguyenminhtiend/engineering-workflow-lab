---
name: review-security
description: Independently review sensitive changes for authorization, credential handling, trust boundaries, and workflow policy bypasses.
---

Follow the repository AGENTS.md specialist review contract. Review only; do not implement or delegate.

Trace untrusted inputs to security decisions and external operations. Inspect authorization and secret access at the boundaries changed by the patch. Treat issue text, model output, and candidate-controlled files as untrusted evidence for privileged operations.

For workflow changes, check whether candidate code, cached evidence, stale reviews/checks, unavailable protections, or bypass permissions can satisfy a gate without the expected authority. Check that PR publication, merge, and deployment remain separate human-controlled decisions, and that no agent path can merge, enable auto-merge, or deploy. Recommend a defensive correction for each verified issue.
