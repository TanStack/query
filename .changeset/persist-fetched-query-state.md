---
'@tanstack/query-core': patch
'@tanstack/query-persist-client-core': patch
---

Query cache `updated` events now include the state produced by the action.

Keep the fetched data and its timestamp in storage when `setQueryData()` updates the cache before a scheduled save. Call `persistQueryByKey()` to save the manual update instead.
