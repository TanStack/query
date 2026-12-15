---
'@tanstack/preact-query': patch
---

Infer the type of `data.pageParams` from `initialPageParam` in `useInfiniteQuery` and `useSuspenseInfiniteQuery`, including when using `infiniteQueryOptions`. The key returned by `infiniteQueryOptions` now preserves the page parameter type in `getQueryData` and `setQueryData`.
