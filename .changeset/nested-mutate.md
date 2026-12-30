---
'@tanstack/query-core': patch
---

Fix callbacks of `mutate` that got the result of another call when a listener of the mutation cache called `mutate` of the same observer.
