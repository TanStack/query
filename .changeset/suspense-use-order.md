---
'@tanstack/react-query': patch
---

Suspense hooks share the promise stored on each query and keep one call to React's `use()` per hook on every render. In tests, await `act` when updating a component that uses Suspense so React can finish lower-priority work such as updating `useDeferredValue`.
