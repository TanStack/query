---
'@tanstack/query-core': patch
---

Make `hashKey` faster for keys without objects. For such keys it calls `JSON.stringify` without the replacer that sorts object keys. The hash stays the same.
