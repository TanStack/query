---
'@tanstack/query-core': patch
---

All fetches share one getter for `signal`, and the `AbortController` is only created when something reads `signal` or the fetch is cancelled. A fetch needs about half of the instructions. A cancelled `streamedQuery` now rejects with the `CancelledError` instead of resolving with the data it has so far, so custom persisters no longer store incomplete data.
