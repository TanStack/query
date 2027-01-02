---
'@tanstack/query-core': patch
---

Prevent a cancelled fetch that has already been superseded by a new fetch from overwriting the new fetch's state with an error
