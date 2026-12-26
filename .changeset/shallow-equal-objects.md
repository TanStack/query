---
'@tanstack/query-core': patch
---

Make `shallowEqualObjects` faster. It reads the keys of each object once, and it checks for own keys only when the two key lists have a different order.
