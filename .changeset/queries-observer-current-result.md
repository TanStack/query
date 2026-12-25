---
'@tanstack/query-core': patch
---

Keep `QueriesObserver.getCurrentResult()` up to date when a query changes a property that `combine` does not read. For example, `isRefetching` now reflects a refetch even when `combine` only reads `data` and the data stays the same.
