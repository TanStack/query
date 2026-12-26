---
'@tanstack/query-core': patch
---

Make partial key matching faster. It checks arrays with `Array.isArray` again, as in v5, and it stops early when one of the two values is not an object. Arrays with extra properties match by index, the same way `hashKey` treats them.
