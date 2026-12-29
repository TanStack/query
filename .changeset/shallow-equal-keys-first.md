---
'@tanstack/query-core': patch
---

Make `shallowEqualObjects` compare the keys before the values. When one comparison found different keys, for example after a component swapped one query option for another, V8 could optimize and discard the function again and again.
