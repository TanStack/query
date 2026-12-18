---
'@tanstack/vue-query': patch
---

Resolve getter `filters` and `options` passed to `invalidateQueries`, instead of ignoring them and invalidating and refetching every query.
