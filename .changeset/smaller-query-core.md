---
'@tanstack/query-core': patch
---

Reduce the bundle size. `query.gcTime` and `mutation.gcTime` are now getters that read the options, so setting them throws a `TypeError`. Custom timeout providers can get `clearTimeout(undefined)`, `clearInterval(undefined)` and IDs that were already cleared, which the global functions ignore as well.
