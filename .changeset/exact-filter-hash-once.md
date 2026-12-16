---
'@tanstack/query-core': patch
---

Hash the query key of exact filters once per `queryCache.find` or `findAll` call, instead of once per cached query. Exact `invalidateQueries`, `refetchQueries`, `removeQueries` and similar calls no longer slow down with the size of the cache.
