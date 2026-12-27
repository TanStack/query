---
'@tanstack/query-persist-client-core': major
---

Pass the query client as the first argument to `persister.removeQueries(queryClient, filters)`. To remove all stored queries, call `persister.removeQueries(queryClient)`.

The per-query persister now uses the query cache's `queryKey.hashFn` for exact matches and `queryKey.equalityFn` for partial matches when saving, restoring, and removing queries.
