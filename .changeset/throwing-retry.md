---
'@tanstack/query-core': patch
---

Fix queries and mutations that never settled when `retry`, `retryDelay` or a cache listener threw. They fail with that error now, so polling goes on, the query can be fetched again, and the next mutation of the `scope` starts. A `retry` function that cancels its own query no longer leaves a failure in the restored state.
