---
'@tanstack/preact-query': patch
'@tanstack/query-core': patch
'@tanstack/react-query': patch
'@tanstack/vue-query': patch
---

`QueriesObserver` keeps its observers in a map by query hash. `getObservers()` returns a new array on every call.

Properties that were read on the result of one query are only tracked for that query. A component that uses `useQueries` without `combine` and reads `data` of one query no longer renders again when only `data` of another query changes.
