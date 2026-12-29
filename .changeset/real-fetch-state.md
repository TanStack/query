---
'@tanstack/angular-query': patch
'@tanstack/lit-query': patch
'@tanstack/preact-query': patch
'@tanstack/query-core': patch
'@tanstack/react-query': patch
'@tanstack/solid-query': patch
'@tanstack/svelte-query': patch
'@tanstack/vue-query': patch
---

Show the real state of a fetch from the first render. A component that joins a running fetch no longer renders `failureCount: 0` first, which needed a second render. While a persisted cache is restored, results also show the real state of the query: a query that something else fetches has `fetchStatus` `'fetching'` or `'paused'` instead of `'idle'`, and a query that has already failed without data has `status` `'error'` instead of `'pending'`.
