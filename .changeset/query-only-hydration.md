---
'@tanstack/query-core': patch
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
'@tanstack/solid-query': patch
---

React, Preact, and Solid can now restore queries without bundling the code that restores mutations. To restore dehydrated state directly in application code, continue to use `hydrate`.
