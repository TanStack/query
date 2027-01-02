---
'@tanstack/query-core': major
'@tanstack/lit-query': patch
'@tanstack/preact-query': patch
'@tanstack/react-query': patch
'@tanstack/vue-query': patch
---

Reduce bundle size by moving optional fetch and mutation code out of shared classes.

- Removed `observer.fetchOptimistic(options)`. To fetch and cache data outside a component, use `await queryClient.query(options)`. It returns the data and reuses fresh cached data. There is no direct replacement that returns the full observer result.
- Removed `client.defaultMutationOptions(options)`. Pass your options directly to the mutation hook or `MutationObserver`. They apply the client defaults and any defaults for the mutation key automatically.

The runtime check for the type of `enabled` now runs only in development. Pass a boolean or a function that returns a boolean.
