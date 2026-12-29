---
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
---

Read the `options` of `HydrationBoundary` directly instead of through a ref. If `options` and `state` change in the same render, new queries now use the new `options` too. Streamed data that has already arrived now also updates an existing query that is still pending or fetching, as `hydrate` already does. In React, an `Activity` that is shown again no longer brings back queries that were removed from the cache.
