---
'@tanstack/query-core': patch
---

All fetches share one getter for `signal`, and the `AbortController` is only created when something reads `signal` or the fetch is cancelled. This makes fetches faster, and finished fetches no longer stay in memory until the next full garbage collection. A cancelled `streamedQuery` now rejects with the `CancelledError` instead of resolving with the data it has so far, so custom persisters no longer store incomplete data.
