---
'@tanstack/query-core': patch
---

Speed up exact query filters. `queryCache.find` and `queryCache.findAll` now hash the key once and look up the matching query directly. This also speeds up calls such as `invalidateQueries({ queryKey, exact: true })` on large caches.
