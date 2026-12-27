---
'@tanstack/query-core': patch
---

Match a `Date` in a query key by value when partially matching keys, so `invalidateQueries` and `refetchQueries` no longer match queries whose date is a different instant.
