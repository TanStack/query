---
'@tanstack/query-core': patch
---

Coalesce `notifyManager` flushes and scheduled callbacks within the same synchronous tick into a single scheduled batch.
