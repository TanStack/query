---
'@tanstack/solid-query': patch
---

Serialize a query that is still fetching into the streamed shell, so a client that hydrates before the stream ends waits for the server's result instead of fetching again
