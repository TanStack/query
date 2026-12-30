---
'@tanstack/query-core': patch
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
'@tanstack/vue-query': patch
---

A removed query doesn't come back when a mounted component rendered just before the removal, for example on a page that the user leaves with a logout that calls `queryClient.clear()`. In React, the last render was committed after the removal, so it created the query again and fetched it. In Preact, an update could create an empty query. In Vue, this happened with `useQueries` after its options had changed.

A component that stays mounted now always keeps its data until its next render, no matter how soon after a render `removeQueries` or `clear` is called. Use `resetQueries` to get new data right away.
