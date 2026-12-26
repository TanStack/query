---
'@tanstack/query-core': patch
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
---

Notify `useQueries` once for all queries that update before the notification batch flushes. Each notification reads the results of all queries, so one notification per updated query made a batch of N updates cost N × N result reads.

`useIsFetching`, `useIsMutating` and `useMutationState` schedule their coalesced notification with `notifyManager` again, so they follow `notifyManager.setScheduler`.
