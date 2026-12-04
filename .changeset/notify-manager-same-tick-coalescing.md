---
'@tanstack/query-core': patch
---

Coalesce `notifyManager` flushes and scheduled callbacks within the same tick into a single scheduled batch. Unbatched `schedule()` and `batchCalls()` callbacks now also run inside `batchNotifyFn`, coalesced callbacks can run before timers or microtasks queued between flushes (so fewer intermediate renders may be observed), and an error thrown by one callback skips remaining callbacks in that task.
