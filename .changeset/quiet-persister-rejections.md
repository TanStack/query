---
'@tanstack/query-persist-client-core': patch
---

fix(query-persist-client-core): handle rejections in `experimental_createQueryPersister` from the refetch after restore, the save after a fetch, and the storage cleanup when restoring fails
