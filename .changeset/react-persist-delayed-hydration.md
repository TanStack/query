---
'@tanstack/react-query': patch
'@tanstack/react-query-persist-client': patch
'@tanstack/query-persist-client-core': patch
---

Fix a hydration mismatch when a persisted query is restored before a React Suspense subtree hydrates.
