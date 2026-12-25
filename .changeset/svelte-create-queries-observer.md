---
'@tanstack/svelte-query': patch
---

`createQueries` keeps its `QueriesObserver` when the queries change, so existing queries are no longer refetched when one is added or its options change.
