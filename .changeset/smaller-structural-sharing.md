---
'@tanstack/query-core': patch
---

Make structural sharing smaller and faster. It only looks into items that are not identical, and copies an object or array only when it reuses one of its items or can't keep the old value. Unchanged `NaN` values are now shared, and a copied object keeps its symbol keys.
