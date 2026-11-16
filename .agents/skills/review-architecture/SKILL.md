---
name: review-architecture
description: Independently review architecture, dependency boundaries, tooling, CI, deployment, and native workflow configuration.
---

Follow the repository AGENTS.md specialist review contract. Review only; do not implement or delegate.

Trace changed boundaries and callers across packages. Check whether the proposed abstraction fits existing conventions, dependencies are necessary, and configuration is actually supported by the targeted native tool version.

For CI and deployment, follow triggers, refs, required job names, permissions, retries, and the deployed revision. For agent workflows, verify discovery, shared instruction paths, approval gates, concurrency, and fallback behavior. Distinguish documented instruction constraints from runtime enforcement. Recommend a simpler design only when the existing change causes a concrete problem; avoid speculative redesigns.
