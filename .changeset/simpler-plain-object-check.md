---
'@tanstack/query-core': major
---

Simplify the plain-object check used for query keys and structural sharing. An object counts as plain when its prototype is `null` or `Object.prototype`, or when its prototype has a `null` prototype. Objects from null-prototype constructors, which some routers and query-string parsers return, still count as plain. Plain objects from another realm, such as an iframe, now count as plain. Objects with a longer prototype chain without a constructor, such as `Object.create(Object.create(Object.create(null)))`, now count as non-plain.
