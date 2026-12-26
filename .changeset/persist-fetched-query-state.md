---
'@tanstack/query-core': patch
'@tanstack/query-persist-client-core': patch
---

Keep the fetched data and its timestamp in storage when `setQueryData()` updates the cache before a scheduled save. Call `persistQueryByKey()` to save the manual update instead.

If you wrap the experimental `persisterFn`, forward all four arguments with `(...args) => persister.persisterFn(...args)`. The new fourth argument is required to save fetched data.
