---
'@tanstack/query-core': patch
---

Make `hashKey` faster for flat keys that contain only primitive values, such as `['todo', 42]`, by skipping the `JSON.stringify` replacer.
