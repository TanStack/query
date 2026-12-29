---
'@tanstack/query-core': patch
---

Simplify the plain-object check used for query keys and structural sharing. It only looks at the prototype, so `arguments` objects, module namespaces and plain objects with a `Symbol.toStringTag` now count as plain, too. The check no longer throws a `TypeError` for an object whose constructor has a null-prototype `prototype`.
