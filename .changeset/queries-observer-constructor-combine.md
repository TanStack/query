---
'@tanstack/query-core': patch
'@tanstack/vue-query': patch
---

`QueriesObserver` now uses a `combine` function passed to its constructor right away, not only after a `setQueries` call that passes it again. Listeners are no longer notified when the combined result stays the same.

In Vue, `refetch` from a combined `useQueries` result no longer fetches the previous query when it is called right after a query key changes.
