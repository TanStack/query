---
'@tanstack/query-core': patch
---

Release previously cached data promptly after a failed refetch or manual cache update followed by a query reset.
Restore the correct query state when cancelling a refetch that replaced an earlier request.
