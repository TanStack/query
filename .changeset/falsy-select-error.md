---
'@tanstack/query-core': patch
---

Treat falsy values, including `null`, thrown from `select` as errors instead of silently returning unselected data. Clear the stored selection error when the selector is removed, and keep repeated `NaN` errors from notifying subscribers.
