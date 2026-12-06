---
'@tanstack/react-query': patch
---

`useQuery` and `useQueries` now render the state their `HydrationBoundary` received while hydrating, so the first client render matches the server HTML and no longer causes a hydration mismatch. A query that was pending when it was dehydrated renders as pending on the server and on the first client render, even if its data has arrived. To have the data in the server HTML, use `useSuspenseQuery`.
