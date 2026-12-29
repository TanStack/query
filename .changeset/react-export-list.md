---
'@tanstack/query-core': patch
'@tanstack/react-query': patch
---

Reduce the size of an import of everything in `@tanstack/react-query`. It lists the values it re-exports from `@tanstack/query-core` one by one now, without the internal helpers for adapters.
