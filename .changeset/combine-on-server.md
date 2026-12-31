---
'@tanstack/query-core': patch
---

On a server, `useQueries` and `QueriesObserver` with `combine` still run it immediately and once per changed query, as in v5. A page that waits for its queries, for example in Vue's `onServerPrefetch`, contains the combined data with every scheduler. If `combine` throws after an update, the query fails, and the code that waits for it gets the error.
