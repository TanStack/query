---
'@tanstack/query-core': patch
---

Simplify the plain-object check used for query keys and structural sharing. The same objects count as plain as before. The check no longer throws a `TypeError` for an object whose constructor has a null-prototype `prototype`.
