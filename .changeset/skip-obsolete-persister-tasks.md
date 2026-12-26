---
'@tanstack/query-persist-client-core': patch
---

Save the fetched result even if the application calls `setQueryData()` before the scheduled save runs. An explicit save takes precedence.

Cancel scheduled saves when `persister.removeQueries()` removes matching queries. Skip the timestamp update and refetch after a restore if the application has removed the query from memory or updated its data.
