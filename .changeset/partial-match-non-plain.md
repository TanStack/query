---
'@tanstack/query-core': patch
---

Compare values that are not plain objects by their hash when partially matching query keys, so a `Date` in a filter no longer matches a query key holding a different `Date`.
