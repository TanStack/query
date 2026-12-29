---
'@tanstack/query-core': patch
---

A mutation keeps the `scope` it was created with. Before, changing the `scope` of a pending mutation blocked the mutations behind it.
