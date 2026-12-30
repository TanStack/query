---
'@tanstack/lit-query': patch
---

Avoid repeatedly synchronizing the same tracked property across parallel query results in `createQueriesController`, while preserving subscriptions for short-circuit reads.
