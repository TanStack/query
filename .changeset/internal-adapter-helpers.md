---
'@tanstack/query-core': major
'@tanstack/angular-query': major
'@tanstack/lit-query': major
'@tanstack/preact-query': major
'@tanstack/react-query': major
'@tanstack/solid-query': major
'@tanstack/svelte-query': major
'@tanstack/vue-query': major
---

Remove `subscribeToSnapshot` from the public exports of Query Core and all framework adapters. To listen for updates in application code, call `subscribe` on the cache or observer. It calls your listener for each update. If you relied on a single notification per batch, you now need to batch those updates yourself.

Adapter authors can import `defaultMutationOptions`, `fetchOptimistic`, `hydrateQueries`, `resolveValue`, and `subscribeToSnapshot` from `@tanstack/query-core/internal`. This entry point may change without notice.
