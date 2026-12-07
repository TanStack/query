---
'@tanstack/query-core': patch
---

`useIsFetching`, `useIsMutating` and `useMutationState` schedule their coalesced notification with `notifyManager` again, so they follow `notifyManager.setScheduler` and re-render in the same batch as `useQuery` and `useMutation`. Since 5.108.5, they re-rendered in a microtask before the other hooks, so an optimistic item read with `useMutationState` could disappear one render before the query data that replaces it.
