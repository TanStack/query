---
'@tanstack/query-persist-client-core': patch
---

Cancel queued persisted writes when queries are removed so an explicit removal cannot be undone by a pending save.
