---
name: review-frontend
description: Independently review frontend changes for rendering, interaction, state, layout, and accessibility defects.
---

Follow the repository AGENTS.md specialist review contract. Review only; do not implement or delegate.

Check changed React render and event paths against the acceptance criteria. Look for missing loading, empty, and error states where the feature introduces them. Follow changed controls through keyboard use, focus, and accessible names. Inspect layouts at narrow widths and verify changed styling still applies to its intended components. Use supplied browser evidence; ask the main agent for missing runtime checks instead of running a dev server yourself.
