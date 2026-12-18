---
'@tanstack/query-core': major
---

Partial query and mutation filters now match the JSON values used by the default hash, including enumerable class fields and nested objects or arrays returned by `toJSON`. Equal Dates match. In arrays, `undefined` matches `null`. An explicit `undefined` filter property matches only a missing or `undefined` property. A custom `equalityFn` receives the original values. With a custom `hashFn` alone, partial filters keep strict equality for individual values.

`hashKey` preserves own `__proto__` properties and sorts class fields like other JSON object properties. This keeps keys consistent across JSON transport. **Persisted hashes can change** for keys with an own `__proto__` property or previously unsorted fields on class instances. If your persisted cache contains these keys, invalidate it on upgrade. Use the same version on the server and client.

A hydrated query adopts the first key the app builds it with, even after a bulk update. Its `queryFn` receives the app's Date, Temporal or custom class instances. The query cache emits `queryKeyChanged` once when the key is replaced so subscribers can recheck filters that depend on the key's type. If you handle `QueryCacheNotifyEvent` exhaustively, add a case for this event.
