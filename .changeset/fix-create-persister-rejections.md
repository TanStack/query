---
'@tanstack/query-persist-client-core': patch
---

Handle failed background refetches and saves in `experimental_createQueryPersister`. If storage cleanup fails during a restore, the persister can still fetch fresh data or restore the remaining queries.
