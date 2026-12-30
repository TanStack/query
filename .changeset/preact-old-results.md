---
'@tanstack/preact-query': patch
---

Fix a removed query coming back into the cache when a component with `useQuery` or `useQueries` unmounts before it gets an update. Don't keep the first data of a mounted `useQuery` or `useQueries` in memory after a refetch.
