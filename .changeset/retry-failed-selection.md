---
'@tanstack/query-core': major
---

Query observers now run `select` again after it throws, even when the data and function are unchanged. Successful selections are still cached. A failed selection can recover without a refetch.
