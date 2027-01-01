---
'@tanstack/query-core': patch
---

Keep a pending mutation in its original `scope` when the observer's `scope` option changes, so mutations queued behind it still run.
