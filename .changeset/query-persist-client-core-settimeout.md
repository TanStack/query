---
'@tanstack/query-persist-client-core': patch
---

Use `setTimeout(..., 0)` instead of `notifyManager.schedule` in `experimental_createQueryPersister` so restored and fetched query state is applied before persisting or running post-restore callbacks, even when a microtask scheduler is configured.
