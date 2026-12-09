---
'@tanstack/query-core': minor
'@tanstack/query-persist-client-core': patch
---

A query persister receives `setDataUpdatedAt` as its fourth argument. When it restores data, it can pass the time the data was fetched, and the query stores the data with that `dataUpdatedAt` in the same update.

`experimental_createQueryPersister` uses it, so observers and cache listeners no longer see restored data with the current time as `dataUpdatedAt`. A refetch after a restore starts before observers are notified of the restored data.

The `success` action in `QueryCache` events names its timestamp `updatedAt` instead of `dataUpdatedAt`.
