---
'@tanstack/query-core': patch
---

Fetch queries, infinite queries and persisted queries through one code path. A retry after a failing persister no longer loads an extra page. A cancelled infinite query no longer requests its remaining pages, even if no page reads the `signal`.
