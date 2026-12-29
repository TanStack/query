---
'@tanstack/query-core': patch
---

Fix the retry of a streamed infinite query whose promise failed. It now uses the query function and the page options of the component.
