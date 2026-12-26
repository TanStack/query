---
'@tanstack/query-persist-client-core': patch
---

Save the cache once for all cache events of the same tick. `persistQueryClientSubscribe` dehydrated the whole cache on every `added`, `removed` and `updated` event, before the persister throttled the write. `persister.persistClient` now runs one microtask after the events. The unsubscribe function saves a change that still waits for its microtask.
