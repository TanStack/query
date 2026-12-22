---
'@tanstack/query-persist-client-core': patch
---

Fix a bug where a manual query update made right after a fetch could be saved to storage as if it came from the server. The persister now saves the query only when its live data is still the fetched result.
