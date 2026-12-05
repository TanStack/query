---
'@tanstack/query-core': patch
---

Reuse the result of an observer result reader when its inputs did not change. After `commit`, the reader of a subscribed observer returns the observer result. This halves the result computations for each `useQuery` render.
