---
'@tanstack/query-core': patch
---

An unused mutation stays in the cache for its `gcTime` after it settles, like a query. Before, it could be removed up to one `gcTime` earlier, because its timer started over again and again while it was pending. With `gcTime: 0`, that kept a timer running all the time.
