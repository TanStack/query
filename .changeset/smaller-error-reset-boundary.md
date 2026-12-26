---
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
---

Reduce the bundle size of the hooks and of `HydrationBoundary`. The functions of `QueryErrorResetBoundary` and `useQueryErrorResetBoundary` are now only part of an app's bundle if the app uses them.
