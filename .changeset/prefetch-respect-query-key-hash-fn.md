---
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
'@tanstack/vue-query': patch
---

`usePrefetchQuery` and `usePrefetchInfiniteQuery` now check the cache with the query's `queryKeyHashFn`, so a query that is already cached under a custom hash is not fetched again.
