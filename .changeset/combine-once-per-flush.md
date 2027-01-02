---
'@tanstack/query-core': minor
'@tanstack/lit-query': patch
---

`useQueries` and `QueriesObserver` run `combine` once for all queries that change before the notify manager flushes. This saves work when the data for many queries arrives together, for example from one batched request.

If `combine` throws during an update, the queries keep their own status and subscribers receive the new results. React and Preact retry `combine` during render so an error boundary can handle the error.

In Lit, `createQueriesController` runs `combine` once per changed query instead of twice.
