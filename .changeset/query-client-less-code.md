---
'@tanstack/query-core': patch
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
'@tanstack/solid-query': patch
'@tanstack/vue-query': patch
---

Reduce the code that finds, updates and refetches queries. `getQueryData`, `getQueryState` and `setQueryData` only hash the key now, instead of applying all default options first.

Some details change:

- An explicit `queryFn: undefined` gets the default query function.
- TypeScript rejects `skipToken` as a default query function on the client, for a query key, or during hydration. You can still pass it to individual queries.
- `query.fetch(options)` needs complete options. It no longer adds the defaults of the query key, and the query keeps this object instead of a copy.
- `query.onFocus()` and `query.onOnline()` are gone. The query cache does their work.
- `queryCache.find()` with `exact: false` checks every query and no longer stops at the first match.
