---
'@tanstack/query-core': patch
'@tanstack/vue-query': patch
---

Fix a TypeScript error when passing an object literal to `setQueryData` for a query whose data type includes `null`.
