---
'@tanstack/svelte-query': patch
---

Keep untracked query result keys fresh in `createBaseQuery` so properties read for the first time after a query settles reflect the latest state.
