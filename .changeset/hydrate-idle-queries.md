---
'@tanstack/query-core': patch
---

Use a streamed promise for every existing query that is not fetching or paused and has no newer data. Before, `hydrate` ignored it for pending queries, for example those of a disabled `useQuery`, so their data was fetched again. A paused query also stays `paused` when it receives streamed data that has already arrived, because its fetch still continues once it can.
