---
'@tanstack/react-query': patch
---

Fix Suspense hooks that could return `undefined` as `data`. This could happen when a component waited for more than one query, or when its queries changed while React waited. Also fix the React error "Update hook called on initial render" when a query resolves immediately while React is waiting for it, which could leave the page empty.
