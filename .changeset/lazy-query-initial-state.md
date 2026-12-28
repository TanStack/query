---
'@tanstack/query-core': patch
---

Avoid keeping a duplicate initial state object on queries without `initialData` and skip redundant default-state allocations during option updates while data is still undefined.
