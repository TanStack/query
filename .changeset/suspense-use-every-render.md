---
'@tanstack/react-query': patch
---

Fix Suspense hooks that could return `undefined` as `data`, also in server-rendered HTML, when a component waits for more than one query. Also fix the React error "Update hook called on initial render" when a query resolves immediately while React is waiting for it, which could leave the page empty. The Suspense hooks now call `use()` on every render.
