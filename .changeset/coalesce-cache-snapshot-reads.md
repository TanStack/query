---
'@tanstack/query-core': patch
'@tanstack/react-query': patch
'@tanstack/preact-query': patch
---

Coalesce cache notifications for fetching counts and mutation state so each React or Preact subscription reads the latest snapshot once per burst.
