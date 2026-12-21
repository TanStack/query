---
'@tanstack/query-core': patch
---

Treat falsy values, including `null`, thrown from `select` as errors instead of silently returning unselected data. Also clear the stored selection error when the selector is removed.
