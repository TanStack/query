---
'@tanstack/query-persist-client-core': patch
---

Save a burst of cache changes once, when the notify manager flushes, instead of dehydrating the whole cache for every change. Writing many queries in a row with persistence enabled no longer freezes the page on a large cache.
