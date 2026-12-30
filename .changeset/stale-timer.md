---
'@tanstack/query-core': patch
---

Keep the stale timer running when new data arrives, instead of starting a new one for every update. It starts again when it fires and the data is still fresh. Updates of a query with a `staleTime` are faster now, most of all when many components use it. `refetchInterval` functions are called once more when the timer starts again.
