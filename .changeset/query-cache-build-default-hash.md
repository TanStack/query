---
'@tanstack/query-core': patch
---

Apply defaulted query options when computing the query hash in `QueryCache.build`, so a configured `queryKeyHashFn` from `defaultOptions.queries` or `setQueryDefaults` is respected and does not create duplicate cache entries.
