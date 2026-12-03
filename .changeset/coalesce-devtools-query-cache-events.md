---
'@tanstack/query-devtools': patch
---

fix(query-devtools): coalesce query and mutation cache events per microtask so 'clear' and 'removeQueries' update the lists once
