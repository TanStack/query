---
'@tanstack/query-core': patch
---

Reset `QueryObserver`'s `isFetchedAfterMount` baseline on `query.reset()` / `queryClient.resetQueries()` so subsequent refetches report `isFetchedAfterMount: true`.
