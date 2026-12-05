---
'@tanstack/query-core': major
'@tanstack/lit-query': patch
'@tanstack/preact-query': patch
'@tanstack/react-query': patch
'@tanstack/vue-query': patch
---

Reduce bundle size by moving optional fetch and mutation code out of shared classes.

If you call the core methods directly, use `fetchOptimistic(client, observer, options)` and `defaultMutationOptions(client, options)` from `@tanstack/query-core`. These functions replace `observer.fetchOptimistic(options)` and `client.defaultMutationOptions(options)`.

The runtime check for the type of `enabled` now runs only in development. Pass a boolean or a function that returns a boolean.
