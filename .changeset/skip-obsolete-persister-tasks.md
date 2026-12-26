---
'@tanstack/query-persist-client-core': patch
---

Cancel scheduled saves when `persister.removeQueries()` removes matching queries. Skip the timestamp update and refetch after a restore if the application has removed the query from memory or updated its data.
