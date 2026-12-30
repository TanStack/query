---
'@tanstack/query-core': major
'@tanstack/react-query': major
'@tanstack/preact-query': major
'@tanstack/angular-query': major
'@tanstack/lit-query': major
'@tanstack/solid-query': major
'@tanstack/svelte-query': major
'@tanstack/vue-query': major
'@tanstack/query-devtools': patch
'@tanstack/query-persist-client-core': patch
---

Core, React and Preact now export client operations as named functions. For example, use `invalidateQueries(client, filters)` to invalidate queries. Bundlers can remove operations that the app does not import.

To keep calling methods, import `QueryClient` from the package's `/full` entry point. In React and Preact, import `useQueryClient` and `QueryClientProvider` from there too. The full client shares the same context and works with the named functions.

In all adapters, the client supplied to query and mutation callbacks has the minimal type. Use the named functions in these callbacks. Angular, Lit, Solid, Svelte and Vue continue to export clients with methods by default.
