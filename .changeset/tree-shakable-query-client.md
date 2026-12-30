---
'@tanstack/query-core': major
'@tanstack/react-query': major
'@tanstack/preact-query': major
'@tanstack/angular-query': major
'@tanstack/lit-query': major
'@tanstack/solid-query': major
'@tanstack/svelte-query': major
'@tanstack/vue-query': major
'@tanstack/eslint-plugin-query': minor
'@tanstack/query-devtools': patch
'@tanstack/query-persist-client-core': patch
---

Core and all framework adapters now export a minimal `QueryClient`. Import operations such as `invalidateQueries` and call `invalidateQueries(client, filters)`. Bundlers can remove operations that the app does not import.

To migrate in stages, import the client and the functions or components that provide and read it from your package's `/full` entry point. The full client keeps the methods and shares its caches with the named functions. Switch the constructor to the default import after migrating the last method call.

The client supplied to query and mutation callbacks always has the minimal type. Use the named functions in these callbacks. In Vue, import them from `@tanstack/vue-query` to preserve ref handling and refetch after reactive updates.

The `prefer-query-options` ESLint rule now checks standalone client calls as well as methods.
