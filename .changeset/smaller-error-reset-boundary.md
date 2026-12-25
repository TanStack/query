---
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
---

Make the query hooks smaller. The functions of `QueryErrorResetBoundary` and `useQueryErrorResetBoundary` are now only part of an app's bundle if the app uses them.
