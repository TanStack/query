---
'@tanstack/svelte-query': patch
---

Keep the same `QueriesObserver` in `createQueries` when the queries change, so queries that stay in the list are not refetched. The observer is still recreated when the `QueryClient` changes.
