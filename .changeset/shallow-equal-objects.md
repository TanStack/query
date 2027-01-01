---
'@tanstack/query-core': patch
---

Simplify `shallowEqualObjects`. It reads the keys of both objects once and no longer uses `for...in`, so V8 keeps the optimized code after a comparison of objects with different keys.
