---
'@tanstack/query-core': patch
---

`refetchQueries` and `invalidateQueries` no longer fetch unused queries without a query function, such as those that only `setQueryData` or `hydrate` have created. They ended with a "Missing queryFn" error after all retries, and the returned promise waited for that.
