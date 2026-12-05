---
'@tanstack/query-core': major
---

Simplify the plain-object check used for query keys and structural sharing. Objects created with `Object.create(null)` still count as plain. Objects that inherit from a custom prototype without a constructor, such as `Object.create(Object.create(null))`, now count as non-plain.
