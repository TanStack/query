---
'@tanstack/query-core': patch
'@tanstack/react-query': patch
---

Reduce the bundle size of Query Core and React Query by declaring internal helpers as `const` arrow functions. This lets minifiers combine adjacent declarations.
