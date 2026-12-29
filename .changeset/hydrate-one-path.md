---
'@tanstack/query-core': patch
---

Restore new, existing and already resolved streamed queries through one code path in `hydrateQueries`. `deserializeData` no longer runs for existing queries that are not updated, so hydrating into a filled cache is much faster. `dehydrate` is faster too. It no longer creates an array for every query and only replaces `data` if there is a `serializeData` function.

The option `initialPromise` of `query.fetch` is gone. If a streamed promise is hydrated while the app is offline, a component that mounts before it is online again now fetches the data itself.
