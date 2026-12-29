---
'@tanstack/query-core': patch
---

Keep newer data that is hydrated or arrives from another tab while a query is fetching when that fetch is cancelled. Before, the query went back to the data from before the fetch. This does not apply to streamed data that had already arrived when it was hydrated.

A fetch fails if a `QueryCache` listener throws on its `fetch` event. Before, the query stayed in `fetching` until the next fetch.

`query.fetch` with fetch options cancels a running fetch if the query has data, unless `cancelRefetch` is `false`. `query.fetchSnapshot` is gone.
