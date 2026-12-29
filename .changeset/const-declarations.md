---
'@tanstack/eslint-plugin-query': patch
'@tanstack/lit-query': patch
'@tanstack/preact-query': patch
'@tanstack/preact-query-devtools': patch
'@tanstack/query-async-storage-persister': patch
'@tanstack/query-broadcast-client-experimental': patch
'@tanstack/query-core': patch
'@tanstack/query-persist-client-core': patch
'@tanstack/react-query': patch
'@tanstack/react-query-devtools': patch
'@tanstack/react-query-next-experimental': patch
'@tanstack/vue-query': patch
---

Reduce the bundle size. The published files declare functions and classes with `const`, so that minifiers can join the declarations.
