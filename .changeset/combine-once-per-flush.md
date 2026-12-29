---
'@tanstack/query-core': minor
'@tanstack/lit-query': patch
---

`useQueries` and `QueriesObserver` with `combine` run it once for all queries that change before the notify manager flushes, not once per changed query. This is faster, most of all when the data of many queries arrives together, for example from one batched request. A `combine` function that throws after an update no longer turns the queries into failed ones. The error is thrown when the notify manager flushes.

In Lit, `createQueriesController` runs `combine` once per changed query instead of twice.
