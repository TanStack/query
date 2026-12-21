---
'@tanstack/lit-query': patch
---

Resolve the `QueryClient` from `QueryClientProvider` before the host's first render so `createQueryController` and `createInfiniteQueryController` render `initialData` immediately, type `data` as never `undefined` in the `createQueryController` result when `initialData` is defined, and reject `infiniteQueryOptions` output, as `useQuery` does in React.
