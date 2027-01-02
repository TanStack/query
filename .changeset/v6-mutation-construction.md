---
'@tanstack/query-core': major
---

Change how code that works with the caches directly creates queries and mutations. Both constructors take separate arguments, apply the defaults of the client, and add the new query or mutation to its cache:

- Replace calls to the internal `mutationCache.build(client, options, state)` method with `new Mutation(client, options, state)`. Query-only bundles can now omit mutation execution code.
- Replace `queryCache.add(new Query({ client, queryKey, queryHash, options, state }))` with `new Query(client, { queryKey, ...options }, state)`. It replaces a cached query with the same hash. Use `queryCache.build(client, options, state)` to get the existing query instead.

`query.setOptions(options)` now requires its argument.
