---
'@tanstack/query-core': patch
---

Make `hashKey` several times faster for keys without objects, such as `['todo', 42]`, by skipping the `JSON.stringify` replacer when there are no object keys to sort.
