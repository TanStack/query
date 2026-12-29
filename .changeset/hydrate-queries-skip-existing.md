---
'@tanstack/query-core': minor
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
---

Add a `skipExisting` parameter to `hydrateQueries`, which leaves queries that are already in the cache alone and returns them. `HydrationBoundary` uses it instead of deciding on its own which queries to hydrate.
