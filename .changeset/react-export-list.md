---
'@tanstack/query-core': patch
'@tanstack/react-query': major
---

Reduce the bundle size when importing all of `@tanstack/react-query` by excluding internal adapter helpers. If you use `subscribeToSnapshot`, import it from `@tanstack/query-core` instead.
