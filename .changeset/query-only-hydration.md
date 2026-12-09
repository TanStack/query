---
'@tanstack/query-core': minor
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
'@tanstack/solid-query': patch
---

Add `hydrateQueries(client, queries, options)` to restore query state. Use it in the React and Preact hydration boundaries and in Solid's query hydration so bundles can omit mutation restoration when they only hydrate queries.
