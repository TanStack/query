---
'@tanstack/react-query': patch
'@tanstack/query-core': patch
---

`useQuery` and `useQueries` now render the state their `HydrationBoundary` received while hydrating, so the first client render matches the server HTML and no longer causes a hydration mismatch. A query that was pending when it was dehydrated renders as pending on the server and on the first client render, even if its data has arrived. Data that went stale after the server render no longer renders as fetching on the first client render, and is refetched right after hydration. When nested boundaries hold the same query, the newest data is rendered. To have the data of a pending query in the server HTML, use `useSuspenseQuery`.
