---
'@tanstack/query-persist-client-core': patch
---

Fix `experimental_createQueryPersister` refetching a restored query when the query was removed from the cache before the deferred restore callback ran.
