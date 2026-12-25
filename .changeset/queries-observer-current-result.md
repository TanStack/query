---
'@tanstack/query-core': patch
---

Fix a case where `useQueries` could stay in a loading state after all requests finished. This could happen when `combine` first read a query's `isFetching` flag after another query finished loading.
