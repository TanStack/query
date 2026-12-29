---
'@tanstack/query-core': patch
---

Fix a query that kept `fetchStatus: 'fetching'` forever if its query function rejected with the `CancelledError` of another query. It now fails with that error.
