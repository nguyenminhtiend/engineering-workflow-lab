---
name: review-security
description: Review sensitive diffs for authorization, credential handling, trust boundaries, and policy bypasses.
---

Trace untrusted inputs to security decisions and external operations. Inspect authorization and secret access at the boundaries changed by the patch. For workflow changes, check whether candidate code, model output, cached evidence, or a stale review can satisfy a gate without the expected authority. Recommend a defensive correction for each verified issue.
