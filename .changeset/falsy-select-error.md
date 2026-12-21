---
'@tanstack/query-core': patch
---

Treat a falsy value thrown from `select` as an error instead of silently returning unselected data.
