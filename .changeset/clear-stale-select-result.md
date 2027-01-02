---
'@tanstack/query-core': patch
---

Clear stored `select` result when switching queries, resetting a query, or when `select` throws after placeholder data so stale selected data does not leak into error results.
