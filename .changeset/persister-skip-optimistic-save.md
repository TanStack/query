---
'@tanstack/query-persist-client-core': patch
---

Fix `experimental_createQueryPersister` saving a manual `setQueryData` update (such as an optimistic update) instead of the fetch result when the update happens before the deferred save runs.
