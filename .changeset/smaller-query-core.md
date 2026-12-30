---
'@tanstack/query-core': patch
---

Reduce the bundle size. `query.gcTime` and `mutation.gcTime` are now getters that read the options, so setting them throws a `TypeError`.
